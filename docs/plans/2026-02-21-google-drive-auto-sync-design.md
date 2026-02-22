# Google Drive Auto-Sync — Design Document

**Status:** APPROVED (Iteration 2 — post design review)
**Date:** 2026-02-21
**Tier:** 2
**Spec Reference:** Section 8.1.2
**Review iteration:** 2

## Goal

Enable personas to automatically ingest documents from configured Google Drive folders into their knowledge base. The system monitors designated folders for new or updated documents and creates `KnowledgeDocument` records with `PENDING_REVIEW` status for admin approval before activation.

**User story:** As a Workflow Owner, I want my persona's knowledge base to stay current with documents I maintain in Google Drive, so that my agents have up-to-date context without manual re-uploads.

## Architecture

Polling-based sync service using Drive API v3. Each persona can have multiple folder sync configurations with independent intervals (default 6 hours). Change detection compares `modifiedTime` against stored document metadata. OAuth tokens are read from the existing NextAuth Account table (Google provider with `drive` scope already requested).

External HTTP calls (Drive API, Google OAuth token endpoint) are abstracted behind injectable interfaces (`DriveApiClient`, `GoogleOAuthClient`) for testability and 100% branch coverage.

### Key Decision: Polling over Webhooks

The spec says "configurable sync frequency (default: every 6 hours)." Push notifications via `changes.watch` add infrastructure complexity (public webhook endpoint, 24h expiration management) that isn't justified for multi-hour intervals. Polling is simpler and reliable.

## Data Model

### Schema Changes

```prisma
// Add to KnowledgeSourceType enum (remove "deferred to Tier 2" comment)
enum KnowledgeSourceType {
  MANUAL
  DRIVE_SYNC
}

// New model
model DriveSyncConfig {
  id              String    @id @default(cuid())
  personaId       String    @map("persona_id")
  driveFolderId   String    @map("drive_folder_id")
  driveFolderName String?   @map("drive_folder_name")
  syncIntervalMin Int       @default(360) @map("sync_interval_min")
  enabled         Boolean   @default(true)
  lastSyncedAt    DateTime? @map("last_synced_at")
  syncLockedAt    DateTime? @map("sync_locked_at")  // Advisory lock for concurrent sync prevention
  lastError       String?   @map("last_error")      // Categorised error code, not raw API message
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")

  persona Persona @relation(fields: [personaId], references: [id])
  @@unique([personaId, driveFolderId])
  @@map("drive_sync_configs")
}

// Add to KnowledgeDocument
model KnowledgeDocument {
  // ... existing fields ...
  driveFileId  String?   @map("drive_file_id")
  lastSyncedAt DateTime? @map("last_synced_at")

  @@index([personaId, driveFileId])  // For change detection lookups during sync
}

// Add to Persona
model Persona {
  // ... existing fields ...
  driveSyncConfigs DriveSyncConfig[]
}
```

### Indexes

- `DriveSyncConfig`: composite unique on `[personaId, driveFolderId]` prevents duplicate folder configs
- `KnowledgeDocument`: composite index on `[personaId, driveFileId]` for change detection lookups during sync

## Service Layer

### Injectable Interfaces

Drive API and OAuth token operations are abstracted behind injectable interfaces for testability:

```typescript
// Drive API abstraction
interface DriveApiClient {
  listFiles(folderId: string, accessToken: string): Promise<DriveFile[]>;
  exportFile(fileId: string, exportMimeType: string, accessToken: string): Promise<string>;
  downloadFile(fileId: string, accessToken: string): Promise<Buffer>;
}

// OAuth token abstraction
interface GoogleOAuthClient {
  refreshAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: number }>;
}
```

Production implementations use `fetch` against Google APIs. Tests inject mocks.

### DriveSyncService

File: `src/server/services/drive-sync.ts`

```typescript
class DriveSyncService {
  constructor(
    private prisma: PrismaClient,
    private driveClient: DriveApiClient,
    private oauthClient: GoogleOAuthClient,
  ) {}

  // Core sync
  async syncFolder(configId: string): Promise<SyncResult>
  async syncAllDue(): Promise<SyncResult[]>

  // OAuth token management (uses Account table + GoogleOAuthClient)
  async getAccessToken(userId: string): Promise<string>

  // Change detection
  private computeContentHash(content: string): string

  // Config management
  async createConfig(input: CreateSyncConfigInput): Promise<DriveSyncConfig>
  async updateConfig(id: string, input: UpdateSyncConfigInput): Promise<DriveSyncConfig>
  async deleteConfig(id: string): Promise<void>
  async getConfigsByPersona(personaId: string): Promise<DriveSyncConfig[]>
  async getConfigStatus(id: string): Promise<SyncStatus>
}
```

### Sync Flow

1. `syncFolder(configId)` loads the config with its persona (`include: { persona: true }`)
2. **Advisory lock check:** If `syncLockedAt` is set and less than 30 minutes old, skip (another sync is in progress). Otherwise, set `syncLockedAt = now()`.
3. **Ownership validation:** Verify config → persona → ownerUserId chain is valid before accessing tokens (defence in depth)
4. Gets OAuth access token for persona owner via `getAccessToken(persona.ownerUserId)`
5. Lists files in the configured Drive folder via `driveClient.listFiles()`
6. For each file with a supported MIME type:
   a. Look up existing `KnowledgeDocument` by `[personaId, driveFileId]`
   b. If not found → download content, compute hash, create new doc with `PENDING_REVIEW` and `sourceType: DRIVE_SYNC`
   c. If found and `modifiedTime` > `lastSyncedAt` → download, re-hash, update doc, reset to `PENDING_REVIEW`
   d. If found and unchanged → skip
7. Update config's `lastSyncedAt`, clear `lastError` and `syncLockedAt`
8. **Audit log:** Write `AuditLog` entry with `action: DRIVE_SYNC_RUN`, `actorType: SYSTEM`
9. On any error, set categorised `lastError` on the config (e.g., `TOKEN_EXPIRED`, `PERMISSION_DENIED`, `RATE_LIMITED`), clear `syncLockedAt`

### Due Config Selection (`syncAllDue`)

Because `syncIntervalMin` differs per config, the due check requires post-query filtering:

```typescript
async syncAllDue(): Promise<SyncResult[]> {
  const configs = await this.prisma.driveSyncConfig.findMany({
    where: {
      enabled: true,
      syncLockedAt: null,  // Skip configs with active sync
    },
    include: { persona: true },
  });

  const now = Date.now();
  const dueConfigs = configs.filter((c) =>
    c.lastSyncedAt === null ||
    c.lastSyncedAt.getTime() + c.syncIntervalMin * 60 * 1000 < now
  );

  return Promise.allSettled(dueConfigs.map((c) => this.syncFolder(c.id)));
}
```

### Supported File Types

| MIME Type | Action |
|---|---|
| `application/vnd.google-apps.document` | Export as `text/plain` via `driveClient.exportFile()` |
| `application/vnd.google-apps.spreadsheet` | Export as `text/csv` via `driveClient.exportFile()` |
| `application/vnd.google-apps.presentation` | Export as `text/plain` via `driveClient.exportFile()` |
| `text/plain`, `text/markdown`, `text/csv` | Download directly via `driveClient.downloadFile()` |

Binary formats (PDF, DOCX) are excluded from sync for MVP — they require content extraction pipelines not yet built. Unsupported MIME types are skipped silently.

### OAuth Token Management

**Important:** `Account.expires_at` is `Int?` (Unix epoch seconds), not `DateTime?`. Token expiry comparison must use `Math.floor(Date.now() / 1000)`.

```typescript
async getAccessToken(userId: string): Promise<string> {
  const account = await this.prisma.account.findFirst({
    where: { userId, provider: "google" },
  });
  if (!account?.refresh_token) throw new Error("No Google OAuth token found");

  const nowSec = Math.floor(Date.now() / 1000);
  if (account.access_token && account.expires_at && account.expires_at > nowSec) {
    return account.access_token;
  }

  // Token expired — refresh via injectable OAuth client
  const refreshed = await this.oauthClient.refreshAccessToken(account.refresh_token);
  await this.prisma.account.update({
    where: { id: account.id },
    data: {
      access_token: refreshed.accessToken,
      expires_at: refreshed.expiresAt,
    },
  });
  return refreshed.accessToken;
}
```

## API Routes

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/drive-sync` | Admin/Owner | Create sync config |
| `GET` | `/api/drive-sync?personaId=X` | Admin/Owner | List configs for persona |
| `PATCH` | `/api/drive-sync/[id]` | Admin/Owner | Update config |
| `DELETE` | `/api/drive-sync/[id]` | Admin/Owner | Delete config |
| `POST` | `/api/drive-sync/[id]/trigger` | Admin/Owner | Manual sync trigger (rate limited: 1/min per config) |
| `GET` | `/api/drive-sync/[id]/status` | Admin/Owner | Sync status |
| `POST` | `/api/drive-sync/cron` | Bearer token | Cron-triggered `syncAllDue()` |

### SyncStatus Response Type

```typescript
interface SyncStatus {
  configId: string;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  syncInProgress: boolean;    // syncLockedAt is set and recent
  documentCount: number;      // KnowledgeDocuments with matching driveFileId
  pendingApproval: number;    // Documents in PENDING_REVIEW status
}
```

### IDOR Protection

All routes validate ownership:
- **POST/GET (collection):** Verify `persona.ownerUserId === session.user.id` (or admin)
- **PATCH/DELETE/trigger/status (item):** Load config → persona → verify `ownerUserId === session.user.id` (or admin)
- **Service layer defence in depth:** `syncFolder()` re-validates the config→persona→owner chain before accessing OAuth tokens

### Validation Schemas

```typescript
const CreateSyncConfigSchema = z.object({
  personaId: z.string().min(1),
  driveFolderId: z.string().min(1),
  driveFolderName: z.string().optional(),
  syncIntervalMin: z.number().int().min(60).max(10080).default(360), // 1h to 7d
});

const UpdateSyncConfigSchema = z.object({
  enabled: z.boolean().optional(),
  syncIntervalMin: z.number().int().min(60).max(10080).optional(),
  driveFolderName: z.string().optional(),
});
```

### DoS Controls

| Control | Limit |
|---|---|
| Max file download size | 50 MB per file |
| Max sync configs per persona | 10 |
| Manual trigger rate limit | 1 per minute per config |
| Max files per folder sync | 500 files |

### Cron Endpoint Security

- Bearer token comparison via `crypto.timingSafeEqual` (not `===`)
- Fail closed: if `DRIVE_SYNC_CRON_SECRET` is unset or empty, return 500
- Timestamp header `X-Cron-Timestamp` checked within 5-minute window to prevent replay

## Audit Trail

All sync operations write to the existing `AuditLog` model:

| Action | Actor | When |
|---|---|---|
| `DRIVE_SYNC_CONFIG_CREATED` | USER | Config created via API |
| `DRIVE_SYNC_CONFIG_UPDATED` | USER | Config updated |
| `DRIVE_SYNC_CONFIG_DELETED` | USER | Config deleted |
| `DRIVE_SYNC_TRIGGERED` | USER | Manual sync triggered |
| `DRIVE_SYNC_RUN` | SYSTEM | Sync completed (details: `{ configId, docsCreated, docsUpdated, docsSkipped }`) |
| `DRIVE_SYNC_FAILED` | SYSTEM | Sync failed (details: `{ configId, error }`) |
| `DRIVE_SYNC_DOC_INGESTED` | SYSTEM | New KnowledgeDocument created from Drive |

## Notification Flow

### Admin Notification for Pending Documents

When a sync creates new `PENDING_REVIEW` documents, the existing `NotificationService` sends a notification to all ADMINs:

> "Drive sync for persona '{personaName}' ingested {count} new document(s) requiring approval."

This uses the existing Slack notification channel (via persona's `slackChannelId`) or falls back to dashboard notification.

### Owner Notification on Sync Errors

When a sync fails with `TOKEN_EXPIRED` or `PERMISSION_DENIED`, the persona owner is notified:

> "Drive sync for your persona '{personaName}' failed: {categorisedError}. Please re-connect your Google account."

## Embedding/RAG Pipeline Handoff

This feature creates `KnowledgeDocument` records with text content and `PENDING_REVIEW` status. The embedding/chunking/RAG pipeline is a separate concern:

- **Current state:** No embedding pipeline exists yet — both manual uploads and Drive sync create metadata-only records
- **Future integration point:** When an admin approves a document (`PENDING_REVIEW → ACTIVE`), an embedding pipeline (not part of this feature) will chunk the content, generate embeddings, and store them in S3
- **No blocking dependency:** Drive sync delivers value immediately as a document tracking system. Agents cannot yet retrieve knowledge via RAG (that's a separate Tier 2/3 feature), but the approval workflow and document metadata are useful for admins managing knowledge

## UI Components

### Persona Detail Page — Drive Sync Section

Added below the existing persona detail content:

- **Header:** "Drive Sync" with "Add Folder" button
- **Folder list:** Table showing configured folders with columns:
  - Folder name / ID
  - Sync interval
  - Last synced time
  - Status (enabled/disabled, categorised error if any)
  - Actions: Sync Now, Edit, Delete
- **Add Folder dialog:** Input for Drive folder ID, optional name, interval picker
- **Error states:** Follow existing `rounded-md bg-red-50 p-3 text-sm text-red-700` pattern for inline errors. Token-expired errors show a yellow banner with "Re-connect Google" guidance.

### Knowledge Documents List

Enhance existing knowledge base UI to show `sourceType` badges:
- `MANUAL` — "Uploaded" badge
- `DRIVE_SYNC` — "Drive Sync" badge with link to source

## Cron / Scheduled Execution

`POST /api/drive-sync/cron` endpoint protected by `DRIVE_SYNC_CRON_SECRET` env var. Called by external scheduler (Vercel Cron, EventBridge, etc.) on a fixed interval (e.g., every 30 minutes). The endpoint calls `syncAllDue()` which filters configs by per-config interval (post-query).

### Concurrent Sync Prevention

Each `DriveSyncConfig` has a `syncLockedAt` field. Before starting a sync, the service sets `syncLockedAt = now()`. If `syncLockedAt` is set and less than 30 minutes old, the config is skipped. This prevents concurrent cron runs from double-syncing and from causing OAuth token refresh race conditions. The lock is cleared on sync completion or failure.

## Error Handling

| Scenario | Action | `lastError` Code |
|---|---|---|
| OAuth token expired, refresh fails | Set error, skip | `TOKEN_EXPIRED` |
| Drive API 403 (no access) | Set error, disable config, notify owner | `PERMISSION_DENIED` |
| Drive API rate limit (429) | Retry with exponential backoff (max 3) | `RATE_LIMITED` |
| File download fails | Log, continue with remaining files | `DOWNLOAD_FAILED` |
| File exceeds 50 MB | Skip file | (not stored — file-level skip) |
| Unsupported MIME type | Skip silently | (not stored — file-level skip) |
| Duplicate folder config | Rejected by DB unique constraint | N/A |

Error messages are categorised codes, not raw API responses, to avoid leaking internal details.

## Security

- OAuth tokens stored in NextAuth `Account` table. `access_token` and `refresh_token` are stored as plaintext per NextAuth convention. DB-level encryption at rest (RDS encryption) provides baseline protection. Application-layer token encryption is deferred as a security hardening follow-up (would require custom NextAuth adapter or Prisma middleware).
- Only persona owners (or admins) can configure sync — IDOR protection at both route and service layer
- Drive API respects Google's sharing permissions — only files accessible to the persona owner are returned
- Cron endpoint uses `crypto.timingSafeEqual` bearer token comparison, fails closed on missing secret
- Error codes are categorised, not raw API messages
- Service-layer defence in depth: `syncFolder()` validates config→persona→owner chain before token access

## Testing Strategy

- **Unit tests:** `DriveSyncService` with mocked Prisma, `DriveApiClient`, and `GoogleOAuthClient`
- **Unit tests:** API route handlers with mocked service
- **Unit tests:** `getAccessToken` — branches: valid token, expired→refresh success, expired→refresh failure, missing refresh token
- **Unit tests:** `syncFolder` — branches: new file, updated file, unchanged file, unsupported MIME, file too large, advisory lock active, ownership validation failure
- **Unit tests:** `syncAllDue` — branches: due configs, not-yet-due configs, disabled configs, locked configs
- **Unit tests:** Content hash computation, MIME type filtering (pure functions)
- **Unit tests:** Cron endpoint — bearer token valid/invalid/missing, timing-safe comparison
- **All TDD** — tests written before implementation
- **100% coverage** required per `.coverage-thresholds.json`

## Out of Scope

- Google Drive Picker UI (folder ID input is sufficient)
- Push notification webhooks
- Document embedding / vector search / RAG retrieval (separate feature — see "Embedding/RAG Pipeline Handoff")
- Recursive subfolder sync
- Cross-persona knowledge sharing
- Binary file content extraction (PDF text, DOCX parsing)
- Application-layer encryption of OAuth tokens (security hardening follow-up)
- OAuth scope reduction (`drive` → `drive.readonly`) — requires re-consent flow for existing users
