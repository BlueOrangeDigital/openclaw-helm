# Google Drive Auto-Sync Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Enable personas to automatically sync documents from configured Google Drive folders into their knowledge base with admin approval workflow.

**Architecture:** Polling-based `DriveSyncService` with injectable `DriveApiClient` and `GoogleOAuthClient` interfaces for testability. Configs stored in `DriveSyncConfig` model with advisory locking for concurrent sync prevention. Documents land as `PENDING_REVIEW` `KnowledgeDocument` records.

**Tech Stack:** Next.js 15 App Router, Prisma ORM, Zod validation, Google Drive API v3, vitest, TypeScript strict mode

---

## Task 1: Schema Migration

**Files:**
- Modify: `prisma/schema.prisma`

**Step 1: Add DRIVE_SYNC to KnowledgeSourceType enum**

In `prisma/schema.prisma`, find the `KnowledgeSourceType` enum (line ~242) and change it from:

```prisma
enum KnowledgeSourceType {
  MANUAL
  // DRIVE_SYNC and LEARNED deferred to Tier 2
}
```

To:

```prisma
enum KnowledgeSourceType {
  MANUAL
  DRIVE_SYNC
  // LEARNED deferred to Tier 3
}
```

**Step 2: Add fields to KnowledgeDocument model**

In the `KnowledgeDocument` model (line ~253), add these fields before the `@@map` line:

```prisma
model KnowledgeDocument {
  id             String              @id @default(cuid())
  personaId      String              @map("persona_id")
  sourceType     KnowledgeSourceType @map("source_type")
  sourceUri      String?             @map("source_uri")
  title          String
  contentHash    String?             @map("content_hash")
  embeddingS3Key String?             @map("embedding_s3_key")
  status         KnowledgeStatus     @default(PENDING_REVIEW)
  approvedById   String?             @map("approved_by")
  driveFileId    String?             @map("drive_file_id")
  lastSyncedAt   DateTime?           @map("last_synced_at")
  createdAt      DateTime            @default(now()) @map("created_at")
  updatedAt      DateTime            @updatedAt @map("updated_at")

  persona    Persona @relation(fields: [personaId], references: [id])
  approvedBy User?   @relation("DocApprovedBy", fields: [approvedById], references: [id])

  @@index([personaId, driveFileId])
  @@map("knowledge_documents")
}
```

**Step 3: Add DriveSyncConfig model**

Add this model after the `KnowledgeDocument` model:

```prisma
model DriveSyncConfig {
  id              String    @id @default(cuid())
  personaId       String    @map("persona_id")
  driveFolderId   String    @map("drive_folder_id")
  driveFolderName String?   @map("drive_folder_name")
  syncIntervalMin Int       @default(360) @map("sync_interval_min")
  enabled         Boolean   @default(true)
  lastSyncedAt    DateTime? @map("last_synced_at")
  syncLockedAt    DateTime? @map("sync_locked_at")
  lastError       String?   @map("last_error")
  createdAt       DateTime  @default(now()) @map("created_at")
  updatedAt       DateTime  @updatedAt @map("updated_at")

  persona Persona @relation(fields: [personaId], references: [id])

  @@unique([personaId, driveFolderId])
  @@map("drive_sync_configs")
}
```

**Step 4: Add relation to Persona model**

In the `Persona` model (line ~91), add after `knowledgeDocuments`:

```prisma
  driveSyncConfigs DriveSyncConfig[]
```

**Step 5: Run Prisma generate**

Run: `pnpm prisma generate`
Expected: Prisma client regenerated successfully

**Step 6: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat: add DriveSyncConfig model and DRIVE_SYNC source type"
```

---

## Task 2: Validation Schemas

**Files:**
- Modify: `src/lib/validation.ts`
- Create: `src/lib/validation-drive-sync.test.ts`

**Step 1: Write the failing tests**

Create `src/lib/validation-drive-sync.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import {
  CreateSyncConfigSchema,
  UpdateSyncConfigSchema,
} from "./validation";

describe("CreateSyncConfigSchema", () => {
  it("accepts valid input with defaults", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "persona_1",
      driveFolderId: "folder_abc123",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.syncIntervalMin).toBe(360);
    }
  });

  it("accepts optional fields", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "p1",
      driveFolderId: "f1",
      driveFolderName: "My Folder",
      syncIntervalMin: 120,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.driveFolderName).toBe("My Folder");
      expect(result.data.syncIntervalMin).toBe(120);
    }
  });

  it("rejects empty personaId", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "",
      driveFolderId: "f1",
    });
    expect(result.success).toBe(false);
  });

  it("rejects empty driveFolderId", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "p1",
      driveFolderId: "",
    });
    expect(result.success).toBe(false);
  });

  it("rejects syncIntervalMin below 60", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "p1",
      driveFolderId: "f1",
      syncIntervalMin: 30,
    });
    expect(result.success).toBe(false);
  });

  it("rejects syncIntervalMin above 10080", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "p1",
      driveFolderId: "f1",
      syncIntervalMin: 20000,
    });
    expect(result.success).toBe(false);
  });
});

describe("UpdateSyncConfigSchema", () => {
  it("accepts partial update with enabled only", () => {
    const result = UpdateSyncConfigSchema.safeParse({ enabled: false });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.enabled).toBe(false);
    }
  });

  it("accepts partial update with syncIntervalMin only", () => {
    const result = UpdateSyncConfigSchema.safeParse({ syncIntervalMin: 720 });
    expect(result.success).toBe(true);
  });

  it("rejects syncIntervalMin below 60", () => {
    const result = UpdateSyncConfigSchema.safeParse({ syncIntervalMin: 10 });
    expect(result.success).toBe(false);
  });

  it("accepts empty object", () => {
    const result = UpdateSyncConfigSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/lib/validation-drive-sync.test.ts`
Expected: FAIL — `CreateSyncConfigSchema` and `UpdateSyncConfigSchema` not exported

**Step 3: Add schemas to validation.ts**

In `src/lib/validation.ts`, add at the end of the file:

```typescript
// --- Drive Sync Schemas ---

export const CreateSyncConfigSchema = z.object({
  personaId: z.string().min(1),
  driveFolderId: z.string().min(1),
  driveFolderName: z.string().optional(),
  syncIntervalMin: z.number().int().min(60).max(10080).default(360),
});
export type CreateSyncConfigInput = z.infer<typeof CreateSyncConfigSchema>;

export const UpdateSyncConfigSchema = z.object({
  enabled: z.boolean().optional(),
  syncIntervalMin: z.number().int().min(60).max(10080).optional(),
  driveFolderName: z.string().optional(),
});
export type UpdateSyncConfigInput = z.infer<typeof UpdateSyncConfigSchema>;
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/lib/validation-drive-sync.test.ts`
Expected: All 10 tests PASS

**Step 5: Commit**

```bash
git add src/lib/validation.ts src/lib/validation-drive-sync.test.ts
git commit -m "feat: add Zod validation schemas for Drive sync config"
```

---

## Task 3: DriveApiClient and GoogleOAuthClient Interfaces + Implementations

**Files:**
- Create: `src/server/integrations/google/drive-api-client.ts`
- Create: `src/server/integrations/google/google-oauth-client.ts`
- Create: `src/server/integrations/google/drive-api-client.test.ts`
- Create: `src/server/integrations/google/google-oauth-client.test.ts`

**Step 1: Write the failing tests for DriveApiClient**

Create `src/server/integrations/google/drive-api-client.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DriveApiClientImpl } from "./drive-api-client";
import type { DriveApiClient, DriveFile } from "./drive-api-client";

describe("DriveApiClientImpl", () => {
  let client: DriveApiClient;
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    client = new DriveApiClientImpl();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("listFiles", () => {
    it("lists files in a folder with correct query params", async () => {
      const mockFiles: DriveFile[] = [
        {
          id: "file_1",
          name: "doc.txt",
          mimeType: "text/plain",
          modifiedTime: "2026-02-21T10:00:00Z",
          size: "1024",
        },
      ];

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ files: mockFiles }),
      });

      const result = await client.listFiles("folder_1", "token_abc");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("'folder_1'+in+parents"),
        expect.objectContaining({
          headers: { Authorization: "Bearer token_abc" },
        }),
      );
      expect(result).toEqual(mockFiles);
    });

    it("throws on API error", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 403,
        statusText: "Forbidden",
      });

      await expect(client.listFiles("f1", "bad_token")).rejects.toThrow(
        "Drive API error: 403",
      );
    });

    it("returns empty array when no files", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ files: [] }),
      });

      const result = await client.listFiles("f1", "token");
      expect(result).toEqual([]);
    });
  });

  describe("exportFile", () => {
    it("exports a Google Doc as text/plain", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        text: () => Promise.resolve("Hello world"),
      });

      const result = await client.exportFile("file_1", "text/plain", "token");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/file_1/export?mimeType=text%2Fplain"),
        expect.objectContaining({
          headers: { Authorization: "Bearer token" },
        }),
      );
      expect(result).toBe("Hello world");
    });

    it("throws on export error", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
      });

      await expect(
        client.exportFile("f1", "text/plain", "token"),
      ).rejects.toThrow("Drive API error: 404");
    });
  });

  describe("downloadFile", () => {
    it("downloads a file as text", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        text: () => Promise.resolve("file content here"),
      });

      const result = await client.downloadFile("file_1", "token");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/file_1?alt=media"),
        expect.objectContaining({
          headers: { Authorization: "Bearer token" },
        }),
      );
      expect(result).toBe("file content here");
    });

    it("throws on download error", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
      });

      await expect(client.downloadFile("f1", "token")).rejects.toThrow(
        "Drive API error: 500",
      );
    });
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/server/integrations/google/drive-api-client.test.ts`
Expected: FAIL — module not found

**Step 3: Implement DriveApiClient**

Create `src/server/integrations/google/drive-api-client.ts`:

```typescript
export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
}

export interface DriveApiClient {
  listFiles(folderId: string, accessToken: string): Promise<DriveFile[]>;
  exportFile(
    fileId: string,
    exportMimeType: string,
    accessToken: string,
  ): Promise<string>;
  downloadFile(fileId: string, accessToken: string): Promise<string>;
}

const DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";

export class DriveApiClientImpl implements DriveApiClient {
  async listFiles(folderId: string, accessToken: string): Promise<DriveFile[]> {
    const query = `'${folderId}'+in+parents+and+trashed=false`;
    const fields = "files(id,name,mimeType,modifiedTime,size)";
    const url = `${DRIVE_FILES_URL}?q=${query}&fields=${fields}&pageSize=500`;

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      throw new Error(`Drive API error: ${response.status}`);
    }

    const data = (await response.json()) as { files: DriveFile[] };
    return data.files ?? [];
  }

  async exportFile(
    fileId: string,
    exportMimeType: string,
    accessToken: string,
  ): Promise<string> {
    const url = `${DRIVE_FILES_URL}/${fileId}/export?mimeType=${encodeURIComponent(exportMimeType)}`;

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      throw new Error(`Drive API error: ${response.status}`);
    }

    return response.text();
  }

  async downloadFile(fileId: string, accessToken: string): Promise<string> {
    const url = `${DRIVE_FILES_URL}/${fileId}?alt=media`;

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      throw new Error(`Drive API error: ${response.status}`);
    }

    return response.text();
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/server/integrations/google/drive-api-client.test.ts`
Expected: All 7 tests PASS

**Step 5: Write the failing tests for GoogleOAuthClient**

Create `src/server/integrations/google/google-oauth-client.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GoogleOAuthClientImpl } from "./google-oauth-client";
import type { GoogleOAuthClient } from "./google-oauth-client";

describe("GoogleOAuthClientImpl", () => {
  let client: GoogleOAuthClient;
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    client = new GoogleOAuthClientImpl("client_id", "client_secret");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("refreshAccessToken", () => {
    it("exchanges refresh token for new access token", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new_access_token",
            expires_in: 3600,
          }),
      });

      const result = await client.refreshAccessToken("refresh_token_123");

      expect(mockFetch).toHaveBeenCalledWith(
        "https://oauth2.googleapis.com/token",
        expect.objectContaining({
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
        }),
      );
      expect(result.accessToken).toBe("new_access_token");
      expect(result.expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000));
    });

    it("throws on token refresh failure", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
        statusText: "Bad Request",
      });

      await expect(
        client.refreshAccessToken("bad_refresh"),
      ).rejects.toThrow("Token refresh failed: 400");
    });

    it("throws when response missing access_token", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ expires_in: 3600 }),
      });

      await expect(
        client.refreshAccessToken("refresh_token"),
      ).rejects.toThrow("Token refresh returned no access_token");
    });
  });
});
```

**Step 6: Run tests to verify they fail**

Run: `pnpm vitest run src/server/integrations/google/google-oauth-client.test.ts`
Expected: FAIL — module not found

**Step 7: Implement GoogleOAuthClient**

Create `src/server/integrations/google/google-oauth-client.ts`:

```typescript
export interface TokenRefreshResult {
  accessToken: string;
  expiresAt: number; // Unix epoch seconds
}

export interface GoogleOAuthClient {
  refreshAccessToken(refreshToken: string): Promise<TokenRefreshResult>;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";

export class GoogleOAuthClientImpl implements GoogleOAuthClient {
  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) {}

  async refreshAccessToken(
    refreshToken: string,
  ): Promise<TokenRefreshResult> {
    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    });

    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new Error(`Token refresh failed: ${response.status}`);
    }

    const data = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };

    if (!data.access_token) {
      throw new Error("Token refresh returned no access_token");
    }

    return {
      accessToken: data.access_token,
      expiresAt: Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600),
    };
  }
}
```

**Step 8: Run tests to verify they pass**

Run: `pnpm vitest run src/server/integrations/google/google-oauth-client.test.ts`
Expected: All 3 tests PASS

**Step 9: Commit**

```bash
git add src/server/integrations/google/drive-api-client.ts src/server/integrations/google/drive-api-client.test.ts src/server/integrations/google/google-oauth-client.ts src/server/integrations/google/google-oauth-client.test.ts
git commit -m "feat: add injectable DriveApiClient and GoogleOAuthClient interfaces"
```

---

## Task 4: DriveSyncService — Core Service

**Files:**
- Create: `src/server/services/drive-sync.ts`
- Create: `src/server/services/drive-sync.test.ts`

**Step 1: Write the failing tests**

Create `src/server/services/drive-sync.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { DriveSyncService } from "./drive-sync";
import type { PrismaClient, DriveSyncConfig, KnowledgeDocument } from "@prisma/client";
import type { DriveApiClient, DriveFile } from "../integrations/google/drive-api-client";
import type { GoogleOAuthClient } from "../integrations/google/google-oauth-client";

const makeConfig = (
  overrides: Partial<DriveSyncConfig> = {},
): DriveSyncConfig => ({
  id: "config_1",
  personaId: "persona_1",
  driveFolderId: "folder_abc",
  driveFolderName: "My Folder",
  syncIntervalMin: 360,
  enabled: true,
  lastSyncedAt: null,
  syncLockedAt: null,
  lastError: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const makeDriveFile = (
  overrides: Partial<DriveFile> = {},
): DriveFile => ({
  id: "drive_file_1",
  name: "doc.txt",
  mimeType: "text/plain",
  modifiedTime: "2026-02-21T10:00:00Z",
  size: "1024",
  ...overrides,
});

const mockPrisma = {
  driveSyncConfig: {
    findUniqueOrThrow: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
  },
  knowledgeDocument: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
  },
  account: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  persona: {
    findUniqueOrThrow: vi.fn(),
  },
  auditLog: {
    create: vi.fn(),
  },
} as unknown as PrismaClient;

const mockDriveClient: DriveApiClient = {
  listFiles: vi.fn(),
  exportFile: vi.fn(),
  downloadFile: vi.fn(),
};

const mockOAuthClient: GoogleOAuthClient = {
  refreshAccessToken: vi.fn(),
};

describe("DriveSyncService", () => {
  let service: DriveSyncService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new DriveSyncService(mockPrisma, mockDriveClient, mockOAuthClient);
  });

  describe("getAccessToken", () => {
    it("returns existing valid token", async () => {
      const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "valid_token",
        refresh_token: "refresh_123",
        expires_at: futureExpiry,
      });

      const token = await service.getAccessToken("user_1");
      expect(token).toBe("valid_token");
      expect(mockOAuthClient.refreshAccessToken).not.toHaveBeenCalled();
    });

    it("refreshes expired token", async () => {
      const pastExpiry = Math.floor(Date.now() / 1000) - 100;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "old_token",
        refresh_token: "refresh_123",
        expires_at: pastExpiry,
      });
      vi.mocked(mockOAuthClient.refreshAccessToken).mockResolvedValue({
        accessToken: "new_token",
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      });

      const token = await service.getAccessToken("user_1");
      expect(token).toBe("new_token");
      expect(mockOAuthClient.refreshAccessToken).toHaveBeenCalledWith("refresh_123");
      expect(mockPrisma.account.update).toHaveBeenCalledWith({
        where: { id: "acc_1" },
        data: {
          access_token: "new_token",
          expires_at: expect.any(Number),
        },
      });
    });

    it("refreshes when expires_at is null", async () => {
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "token",
        refresh_token: "refresh_123",
        expires_at: null,
      });
      vi.mocked(mockOAuthClient.refreshAccessToken).mockResolvedValue({
        accessToken: "new_token",
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      });

      const token = await service.getAccessToken("user_1");
      expect(token).toBe("new_token");
    });

    it("throws when no Google account found", async () => {
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue(null);

      await expect(service.getAccessToken("user_1")).rejects.toThrow(
        "No Google OAuth token found",
      );
    });

    it("throws when no refresh_token available", async () => {
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: null,
        refresh_token: null,
        expires_at: null,
      });

      await expect(service.getAccessToken("user_1")).rejects.toThrow(
        "No Google OAuth token found",
      );
    });
  });

  describe("computeContentHash", () => {
    it("returns consistent SHA-256 hash", () => {
      const hash1 = service.computeContentHash("hello world");
      const hash2 = service.computeContentHash("hello world");
      expect(hash1).toBe(hash2);
      expect(hash1).toMatch(/^[a-f0-9]{64}$/);
    });

    it("returns different hash for different content", () => {
      const hash1 = service.computeContentHash("hello");
      const hash2 = service.computeContentHash("world");
      expect(hash1).not.toBe(hash2);
    });
  });

  describe("syncFolder", () => {
    const configWithPersona = {
      ...makeConfig(),
      persona: { id: "persona_1", ownerUserId: "user_1" },
    };

    beforeEach(() => {
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(
        configWithPersona,
      );
      const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "valid_token",
        refresh_token: "r",
        expires_at: futureExpiry,
      });
    });

    it("creates new KnowledgeDocument for new text file", async () => {
      const driveFile = makeDriveFile({ mimeType: "text/plain" });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.downloadFile).mockResolvedValue("file content");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue(null);

      await service.syncFolder("config_1");

      expect(mockPrisma.knowledgeDocument.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          personaId: "persona_1",
          title: "doc.txt",
          sourceType: "DRIVE_SYNC",
          driveFileId: "drive_file_1",
          status: "PENDING_REVIEW",
          contentHash: expect.any(String),
        }),
      });
    });

    it("exports Google Docs as text/plain", async () => {
      const driveFile = makeDriveFile({
        mimeType: "application/vnd.google-apps.document",
        name: "My Doc",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.exportFile).mockResolvedValue("exported content");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue(null);

      await service.syncFolder("config_1");

      expect(mockDriveClient.exportFile).toHaveBeenCalledWith(
        "drive_file_1",
        "text/plain",
        "valid_token",
      );
      expect(mockPrisma.knowledgeDocument.create).toHaveBeenCalled();
    });

    it("exports Google Sheets as text/csv", async () => {
      const driveFile = makeDriveFile({
        mimeType: "application/vnd.google-apps.spreadsheet",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.exportFile).mockResolvedValue("a,b,c");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue(null);

      await service.syncFolder("config_1");

      expect(mockDriveClient.exportFile).toHaveBeenCalledWith(
        "drive_file_1",
        "text/csv",
        "valid_token",
      );
    });

    it("skips unsupported MIME types", async () => {
      const driveFile = makeDriveFile({ mimeType: "application/pdf" });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);

      await service.syncFolder("config_1");

      expect(mockDriveClient.downloadFile).not.toHaveBeenCalled();
      expect(mockDriveClient.exportFile).not.toHaveBeenCalled();
      expect(mockPrisma.knowledgeDocument.create).not.toHaveBeenCalled();
    });

    it("updates existing doc when modifiedTime is newer", async () => {
      const driveFile = makeDriveFile({
        modifiedTime: "2026-02-21T15:00:00Z",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.downloadFile).mockResolvedValue("updated content");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue({
        id: "doc_1",
        lastSyncedAt: new Date("2026-02-21T10:00:00Z"),
        contentHash: "old_hash",
      } as unknown as KnowledgeDocument);

      await service.syncFolder("config_1");

      expect(mockPrisma.knowledgeDocument.update).toHaveBeenCalledWith({
        where: { id: "doc_1" },
        data: expect.objectContaining({
          contentHash: expect.any(String),
          status: "PENDING_REVIEW",
          lastSyncedAt: expect.any(Date),
        }),
      });
    });

    it("skips doc when modifiedTime is not newer", async () => {
      const driveFile = makeDriveFile({
        modifiedTime: "2026-02-21T08:00:00Z",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue({
        id: "doc_1",
        lastSyncedAt: new Date("2026-02-21T10:00:00Z"),
        contentHash: "hash",
      } as unknown as KnowledgeDocument);

      await service.syncFolder("config_1");

      expect(mockDriveClient.downloadFile).not.toHaveBeenCalled();
      expect(mockPrisma.knowledgeDocument.update).not.toHaveBeenCalled();
    });

    it("skips config when syncLockedAt is recent", async () => {
      const lockedConfig = {
        ...configWithPersona,
        syncLockedAt: new Date(Date.now() - 10 * 60 * 1000), // 10 min ago
      };
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(
        lockedConfig,
      );

      const result = await service.syncFolder("config_1");

      expect(result.skipped).toBe(true);
      expect(mockDriveClient.listFiles).not.toHaveBeenCalled();
    });

    it("updates lastSyncedAt and clears lock on success", async () => {
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([]);

      await service.syncFolder("config_1");

      expect(mockPrisma.driveSyncConfig.update).toHaveBeenCalledWith({
        where: { id: "config_1" },
        data: expect.objectContaining({
          lastSyncedAt: expect.any(Date),
          syncLockedAt: null,
          lastError: null,
        }),
      });
    });

    it("sets categorised error and clears lock on failure", async () => {
      vi.mocked(mockDriveClient.listFiles).mockRejectedValue(
        new Error("Drive API error: 403"),
      );

      await service.syncFolder("config_1");

      expect(mockPrisma.driveSyncConfig.update).toHaveBeenCalledWith({
        where: { id: "config_1" },
        data: expect.objectContaining({
          lastError: "PERMISSION_DENIED",
          syncLockedAt: null,
        }),
      });
    });

    it("writes audit log on successful sync", async () => {
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([]);

      await service.syncFolder("config_1");

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorType: "SYSTEM",
          actorId: "system",
          action: "DRIVE_SYNC_RUN",
          resourceType: "DriveSyncConfig",
          resourceId: "config_1",
          outcome: "SUCCESS",
        }),
      });
    });

    it("writes audit log on failed sync", async () => {
      vi.mocked(mockDriveClient.listFiles).mockRejectedValue(
        new Error("Drive API error: 429"),
      );

      await service.syncFolder("config_1");

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "DRIVE_SYNC_FAILED",
          outcome: "FAILURE",
        }),
      });
    });
  });

  describe("syncAllDue", () => {
    it("filters to due configs and syncs them", async () => {
      const dueConfig = {
        ...makeConfig({ id: "c1", lastSyncedAt: new Date(Date.now() - 7 * 60 * 60 * 1000) }),
        persona: { id: "p1", ownerUserId: "u1" },
      };
      const notDueConfig = {
        ...makeConfig({ id: "c2", lastSyncedAt: new Date(Date.now() - 1 * 60 * 60 * 1000) }),
        persona: { id: "p2", ownerUserId: "u2" },
      };
      vi.mocked(mockPrisma.driveSyncConfig.findMany).mockResolvedValue([
        dueConfig,
        notDueConfig,
      ]);

      // For the due config's sync
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(dueConfig);
      const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "token",
        refresh_token: "r",
        expires_at: futureExpiry,
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([]);

      const results = await service.syncAllDue();

      // Only the due config should be synced (c1 is 7h old, interval is 6h)
      // c2 is 1h old, interval is 6h — not due
      expect(results.length).toBe(1);
    });

    it("includes configs with null lastSyncedAt", async () => {
      const neverSynced = {
        ...makeConfig({ id: "c1", lastSyncedAt: null }),
        persona: { id: "p1", ownerUserId: "u1" },
      };
      vi.mocked(mockPrisma.driveSyncConfig.findMany).mockResolvedValue([neverSynced]);
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(neverSynced);
      const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "token",
        refresh_token: "r",
        expires_at: futureExpiry,
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([]);

      const results = await service.syncAllDue();
      expect(results.length).toBe(1);
    });
  });

  describe("createConfig", () => {
    it("creates a config and writes audit log", async () => {
      vi.mocked(mockPrisma.driveSyncConfig.count).mockResolvedValue(0);
      vi.mocked(mockPrisma.driveSyncConfig.create).mockResolvedValue(makeConfig());

      const result = await service.createConfig(
        {
          personaId: "persona_1",
          driveFolderId: "folder_abc",
          driveFolderName: "My Folder",
          syncIntervalMin: 360,
        },
        "user_1",
      );

      expect(result.id).toBe("config_1");
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "DRIVE_SYNC_CONFIG_CREATED",
          actorType: "USER",
          actorId: "user_1",
        }),
      });
    });

    it("throws when persona has 10+ configs", async () => {
      vi.mocked(mockPrisma.driveSyncConfig.count).mockResolvedValue(10);

      await expect(
        service.createConfig(
          { personaId: "p1", driveFolderId: "f1", syncIntervalMin: 360 },
          "user_1",
        ),
      ).rejects.toThrow("Maximum 10 sync configs per persona");
    });
  });

  describe("deleteConfig", () => {
    it("deletes config and writes audit log", async () => {
      vi.mocked(mockPrisma.driveSyncConfig.delete).mockResolvedValue(makeConfig());

      await service.deleteConfig("config_1", "user_1");

      expect(mockPrisma.driveSyncConfig.delete).toHaveBeenCalledWith({
        where: { id: "config_1" },
      });
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "DRIVE_SYNC_CONFIG_DELETED",
        }),
      });
    });
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/server/services/drive-sync.test.ts`
Expected: FAIL — `DriveSyncService` not found

**Step 3: Implement DriveSyncService**

Create `src/server/services/drive-sync.ts`:

```typescript
import { createHash } from "node:crypto";
import type { PrismaClient, DriveSyncConfig } from "@prisma/client";
import type {
  DriveApiClient,
  DriveFile,
} from "../integrations/google/drive-api-client";
import type { GoogleOAuthClient } from "../integrations/google/google-oauth-client";

export interface SyncResult {
  configId: string;
  skipped: boolean;
  docsCreated: number;
  docsUpdated: number;
  docsSkipped: number;
  error?: string;
}

export interface SyncStatus {
  configId: string;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  syncInProgress: boolean;
  documentCount: number;
  pendingApproval: number;
}

// MIME types we can handle
const GOOGLE_DOC = "application/vnd.google-apps.document";
const GOOGLE_SHEET = "application/vnd.google-apps.spreadsheet";
const GOOGLE_SLIDES = "application/vnd.google-apps.presentation";
const SUPPORTED_MIME_TYPES = new Set([
  GOOGLE_DOC,
  GOOGLE_SHEET,
  GOOGLE_SLIDES,
  "text/plain",
  "text/markdown",
  "text/csv",
]);

const EXPORT_MIME_MAP: Record<string, string> = {
  [GOOGLE_DOC]: "text/plain",
  [GOOGLE_SHEET]: "text/csv",
  [GOOGLE_SLIDES]: "text/plain",
};

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
const LOCK_TIMEOUT_MS = 30 * 60 * 1000; // 30 min
const MAX_CONFIGS_PER_PERSONA = 10;

function categoriseError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes("403")) return "PERMISSION_DENIED";
  if (msg.includes("429")) return "RATE_LIMITED";
  if (msg.includes("401")) return "TOKEN_EXPIRED";
  if (msg.includes("Token refresh failed")) return "TOKEN_EXPIRED";
  if (msg.includes("No Google OAuth token")) return "TOKEN_EXPIRED";
  return "SYNC_ERROR";
}

export class DriveSyncService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly driveClient: DriveApiClient,
    private readonly oauthClient: GoogleOAuthClient,
  ) {}

  async getAccessToken(userId: string): Promise<string> {
    const account = await this.prisma.account.findFirst({
      where: { userId, provider: "google" },
    });

    if (!account?.refresh_token) {
      throw new Error("No Google OAuth token found");
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      account.access_token &&
      account.expires_at &&
      account.expires_at > nowSec
    ) {
      return account.access_token;
    }

    // Token expired or missing — refresh
    const refreshed = await this.oauthClient.refreshAccessToken(
      account.refresh_token,
    );
    await this.prisma.account.update({
      where: { id: account.id },
      data: {
        access_token: refreshed.accessToken,
        expires_at: refreshed.expiresAt,
      },
    });
    return refreshed.accessToken;
  }

  computeContentHash(content: string): string {
    return createHash("sha256").update(content).digest("hex");
  }

  async syncFolder(configId: string): Promise<SyncResult> {
    const result: SyncResult = {
      configId,
      skipped: false,
      docsCreated: 0,
      docsUpdated: 0,
      docsSkipped: 0,
    };

    const config = await this.prisma.driveSyncConfig.findUniqueOrThrow({
      where: { id: configId },
      include: { persona: true },
    });

    // Advisory lock check
    if (
      config.syncLockedAt &&
      Date.now() - config.syncLockedAt.getTime() < LOCK_TIMEOUT_MS
    ) {
      result.skipped = true;
      return result;
    }

    // Acquire advisory lock
    await this.prisma.driveSyncConfig.update({
      where: { id: configId },
      data: { syncLockedAt: new Date() },
    });

    try {
      const accessToken = await this.getAccessToken(
        config.persona.ownerUserId,
      );
      const files = await this.driveClient.listFiles(
        config.driveFolderId,
        accessToken,
      );

      for (const file of files) {
        if (!SUPPORTED_MIME_TYPES.has(file.mimeType)) {
          result.docsSkipped++;
          continue;
        }

        if (file.size && parseInt(file.size, 10) > MAX_FILE_SIZE_BYTES) {
          result.docsSkipped++;
          continue;
        }

        const existing = await this.prisma.knowledgeDocument.findFirst({
          where: {
            personaId: config.personaId,
            driveFileId: file.id,
          },
        });

        if (existing) {
          // Check if file was modified since last sync
          const fileModified = new Date(file.modifiedTime);
          if (existing.lastSyncedAt && fileModified <= existing.lastSyncedAt) {
            result.docsSkipped++;
            continue;
          }

          // File was updated — re-download and update
          const content = await this.downloadContent(file, accessToken);
          const hash = this.computeContentHash(content);

          if (hash === existing.contentHash) {
            result.docsSkipped++;
            continue;
          }

          await this.prisma.knowledgeDocument.update({
            where: { id: existing.id },
            data: {
              contentHash: hash,
              status: "PENDING_REVIEW",
              lastSyncedAt: new Date(),
            },
          });
          result.docsUpdated++;
        } else {
          // New file — download and create
          const content = await this.downloadContent(file, accessToken);
          const hash = this.computeContentHash(content);

          await this.prisma.knowledgeDocument.create({
            data: {
              personaId: config.personaId,
              title: file.name,
              sourceType: "DRIVE_SYNC",
              driveFileId: file.id,
              sourceUri: `https://drive.google.com/file/d/${file.id}`,
              contentHash: hash,
              status: "PENDING_REVIEW",
              lastSyncedAt: new Date(),
            },
          });
          result.docsCreated++;

          // Audit log for document ingestion
          await this.prisma.auditLog.create({
            data: {
              actorType: "SYSTEM",
              actorId: "system",
              action: "DRIVE_SYNC_DOC_INGESTED",
              resourceType: "KnowledgeDocument",
              resourceId: file.id,
              details: { fileName: file.name, configId },
              outcome: "SUCCESS",
            },
          });
        }
      }

      // Success — update config
      await this.prisma.driveSyncConfig.update({
        where: { id: configId },
        data: {
          lastSyncedAt: new Date(),
          syncLockedAt: null,
          lastError: null,
        },
      });

      // Audit log for sync run
      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "DRIVE_SYNC_RUN",
          resourceType: "DriveSyncConfig",
          resourceId: configId,
          details: {
            docsCreated: result.docsCreated,
            docsUpdated: result.docsUpdated,
            docsSkipped: result.docsSkipped,
          },
          outcome: "SUCCESS",
        },
      });

      return result;
    } catch (error) {
      const errorCode = categoriseError(error);
      result.error = errorCode;

      // Release lock and set error
      await this.prisma.driveSyncConfig.update({
        where: { id: configId },
        data: {
          lastError: errorCode,
          syncLockedAt: null,
        },
      });

      // Audit log for failure
      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "DRIVE_SYNC_FAILED",
          resourceType: "DriveSyncConfig",
          resourceId: configId,
          details: { error: errorCode },
          outcome: "FAILURE",
        },
      });

      return result;
    }
  }

  async syncAllDue(): Promise<SyncResult[]> {
    const configs = await this.prisma.driveSyncConfig.findMany({
      where: {
        enabled: true,
        syncLockedAt: null,
      },
      include: { persona: true },
    });

    const now = Date.now();
    const dueConfigs = configs.filter(
      (c) =>
        c.lastSyncedAt === null ||
        c.lastSyncedAt.getTime() + c.syncIntervalMin * 60 * 1000 < now,
    );

    const settled = await Promise.allSettled(
      dueConfigs.map((c) => this.syncFolder(c.id)),
    );

    return settled
      .filter(
        (s): s is PromiseFulfilledResult<SyncResult> => s.status === "fulfilled",
      )
      .map((s) => s.value);
  }

  async createConfig(
    input: {
      personaId: string;
      driveFolderId: string;
      driveFolderName?: string;
      syncIntervalMin: number;
    },
    actorId: string,
  ): Promise<DriveSyncConfig> {
    const count = await this.prisma.driveSyncConfig.count({
      where: { personaId: input.personaId },
    });
    if (count >= MAX_CONFIGS_PER_PERSONA) {
      throw new Error("Maximum 10 sync configs per persona");
    }

    const config = await this.prisma.driveSyncConfig.create({
      data: {
        personaId: input.personaId,
        driveFolderId: input.driveFolderId,
        driveFolderName: input.driveFolderName ?? null,
        syncIntervalMin: input.syncIntervalMin,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId,
        action: "DRIVE_SYNC_CONFIG_CREATED",
        resourceType: "DriveSyncConfig",
        resourceId: config.id,
        details: {
          personaId: input.personaId,
          driveFolderId: input.driveFolderId,
        },
        outcome: "SUCCESS",
      },
    });

    return config;
  }

  async updateConfig(
    id: string,
    input: {
      enabled?: boolean;
      syncIntervalMin?: number;
      driveFolderName?: string;
    },
    actorId: string,
  ): Promise<DriveSyncConfig> {
    const config = await this.prisma.driveSyncConfig.update({
      where: { id },
      data: input,
    });

    await this.prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId,
        action: "DRIVE_SYNC_CONFIG_UPDATED",
        resourceType: "DriveSyncConfig",
        resourceId: id,
        details: input,
        outcome: "SUCCESS",
      },
    });

    return config;
  }

  async deleteConfig(id: string, actorId: string): Promise<void> {
    await this.prisma.driveSyncConfig.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId,
        action: "DRIVE_SYNC_CONFIG_DELETED",
        resourceType: "DriveSyncConfig",
        resourceId: id,
        details: {},
        outcome: "SUCCESS",
      },
    });
  }

  async getConfigsByPersona(personaId: string): Promise<DriveSyncConfig[]> {
    return this.prisma.driveSyncConfig.findMany({
      where: { personaId },
      orderBy: { createdAt: "desc" },
    });
  }

  async getConfigStatus(id: string): Promise<SyncStatus> {
    const config = await this.prisma.driveSyncConfig.findUniqueOrThrow({
      where: { id },
    });

    const documentCount = await this.prisma.knowledgeDocument.count({
      where: { personaId: config.personaId, sourceType: "DRIVE_SYNC" },
    });

    const pendingApproval = await this.prisma.knowledgeDocument.count({
      where: {
        personaId: config.personaId,
        sourceType: "DRIVE_SYNC",
        status: "PENDING_REVIEW",
      },
    });

    return {
      configId: config.id,
      enabled: config.enabled,
      lastSyncedAt: config.lastSyncedAt?.toISOString() ?? null,
      lastError: config.lastError,
      syncInProgress:
        config.syncLockedAt !== null &&
        Date.now() - config.syncLockedAt.getTime() < LOCK_TIMEOUT_MS,
      documentCount,
      pendingApproval,
    };
  }

  private async downloadContent(
    file: DriveFile,
    accessToken: string,
  ): Promise<string> {
    const exportMime = EXPORT_MIME_MAP[file.mimeType];
    if (exportMime) {
      return this.driveClient.exportFile(file.id, exportMime, accessToken);
    }
    return this.driveClient.downloadFile(file.id, accessToken);
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/server/services/drive-sync.test.ts`
Expected: All tests PASS

**Step 5: Commit**

```bash
git add src/server/services/drive-sync.ts src/server/services/drive-sync.test.ts
git commit -m "feat: add DriveSyncService with injectable dependencies and audit trail"
```

---

## Task 5: Middleware Protection

**Files:**
- Modify: `src/middleware.ts`
- Modify: `src/middleware.test.ts`

**Step 1: Write the failing test**

In `src/middleware.test.ts`, add a new describe block (follow the existing `/api/costs` test pattern):

```typescript
describe("/api/drive-sync", () => {
  it("returns 401 for unauthenticated requests to /api/drive-sync", async () => {
    const req = new NextRequest(new URL("http://localhost/api/drive-sync"));
    Object.defineProperty(req, "auth", { value: null });

    const response = await middleware(req);
    expect(response?.status).toBe(401);
  });

  it("allows authenticated requests to /api/drive-sync", async () => {
    const req = new NextRequest(new URL("http://localhost/api/drive-sync"));
    Object.defineProperty(req, "auth", {
      value: { user: { id: "u1", role: "OWNER" } },
    });

    const response = await middleware(req);
    expect(response).toBeUndefined();
  });

  it("returns 401 for unauthenticated /api/drive-sync/cron", async () => {
    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cron"));
    Object.defineProperty(req, "auth", { value: null });

    const response = await middleware(req);
    expect(response?.status).toBe(401);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/middleware.test.ts`
Expected: FAIL — the new tests fail because /api/drive-sync is not protected

**Step 3: Add middleware protection**

In `src/middleware.ts`, add a new block after the `/api/costs` block (follow the exact same pattern):

```typescript
  if (pathname.startsWith("/api/drive-sync")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/middleware.test.ts`
Expected: All tests PASS

**Step 5: Commit**

```bash
git add src/middleware.ts src/middleware.test.ts
git commit -m "feat: add middleware protection for /api/drive-sync routes"
```

---

## Task 6: API Routes — CRUD + Trigger + Status

**Files:**
- Create: `src/app/api/drive-sync/route.ts`
- Create: `src/app/api/drive-sync/route.test.ts`
- Create: `src/app/api/drive-sync/[id]/route.ts`
- Create: `src/app/api/drive-sync/[id]/route.test.ts`
- Create: `src/app/api/drive-sync/[id]/trigger/route.ts`
- Create: `src/app/api/drive-sync/[id]/trigger/route.test.ts`
- Create: `src/app/api/drive-sync/[id]/status/route.ts`
- Create: `src/app/api/drive-sync/[id]/status/route.test.ts`

**Step 1: Write the failing tests for POST/GET collection routes**

Create `src/app/api/drive-sync/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
}));
vi.mock("@/server/db/client", () => ({
  prisma: {
    persona: { findUniqueOrThrow: vi.fn() },
    driveSyncConfig: { findMany: vi.fn(), count: vi.fn(), create: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { GET, POST } from "./route";

describe("GET /api/drive-sync", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns configs for persona owned by user", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.persona.findUniqueOrThrow).mockResolvedValue({
      id: "p1",
      ownerUserId: "u1",
    } as never);
    vi.mocked(prisma.driveSyncConfig.findMany).mockResolvedValue([]);

    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync?personaId=p1"),
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
  });

  it("returns 400 without personaId", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync"));
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it("returns 403 for non-owner non-admin", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u2", role: "OWNER" },
    } as never);
    vi.mocked(prisma.persona.findUniqueOrThrow).mockResolvedValue({
      id: "p1",
      ownerUserId: "u1",
    } as never);

    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync?personaId=p1"),
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
  });
});

describe("POST /api/drive-sync", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates sync config for owned persona", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.persona.findUniqueOrThrow).mockResolvedValue({
      id: "p1",
      ownerUserId: "u1",
    } as never);
    vi.mocked(prisma.driveSyncConfig.count).mockResolvedValue(0);
    vi.mocked(prisma.driveSyncConfig.create).mockResolvedValue({
      id: "cfg_1",
      personaId: "p1",
      driveFolderId: "f1",
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync"), {
      method: "POST",
      body: JSON.stringify({
        personaId: "p1",
        driveFolderId: "f1",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
  });

  it("returns 400 for invalid body", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync"), {
      method: "POST",
      body: JSON.stringify({ personaId: "" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/drive-sync/route.test.ts`
Expected: FAIL — module not found

**Step 3: Implement collection routes**

Create `src/app/api/drive-sync/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreateSyncConfigSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const session = await requireAuth();
    const user = session.user;
    const personaId = request.nextUrl.searchParams.get("personaId");

    if (!personaId) {
      return NextResponse.json(
        { error: "personaId query parameter is required" },
        { status: 400 },
      );
    }

    const persona = await prisma.persona.findUniqueOrThrow({
      where: { id: personaId },
    });

    if (user.role !== "ADMIN" && persona.ownerUserId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const configs = await prisma.driveSyncConfig.findMany({
      where: { personaId },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(configs);
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    const user = session.user;
    const body = await request.json();

    const parsed = CreateSyncConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const persona = await prisma.persona.findUniqueOrThrow({
      where: { id: parsed.data.personaId },
    });

    if (user.role !== "ADMIN" && persona.ownerUserId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // DoS control: max 10 configs per persona
    const count = await prisma.driveSyncConfig.count({
      where: { personaId: parsed.data.personaId },
    });
    if (count >= 10) {
      return NextResponse.json(
        { error: "Maximum 10 sync configs per persona" },
        { status: 409 },
      );
    }

    const config = await prisma.driveSyncConfig.create({
      data: {
        personaId: parsed.data.personaId,
        driveFolderId: parsed.data.driveFolderId,
        driveFolderName: parsed.data.driveFolderName ?? null,
        syncIntervalMin: parsed.data.syncIntervalMin,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: user.id,
        action: "DRIVE_SYNC_CONFIG_CREATED",
        resourceType: "DriveSyncConfig",
        resourceId: config.id,
        details: {
          personaId: parsed.data.personaId,
          driveFolderId: parsed.data.driveFolderId,
        },
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json(config, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/drive-sync/route.test.ts`
Expected: All tests PASS

**Step 5: Write tests, implement, and test the [id] routes (PATCH/DELETE)**

Create `src/app/api/drive-sync/[id]/route.ts` with PATCH and DELETE handlers following the same pattern. The PATCH handler validates with `UpdateSyncConfigSchema`, loads the config with its persona, checks ownership, and updates. DELETE loads, checks ownership, and deletes.

Create `src/app/api/drive-sync/[id]/route.test.ts` with tests for:
- PATCH success (returns 200)
- PATCH validation error (returns 400)
- PATCH ownership check (returns 403)
- DELETE success (returns 200)
- DELETE ownership check (returns 403)

**Step 6: Write tests, implement, and test the trigger route**

Create `src/app/api/drive-sync/[id]/trigger/route.ts` — POST handler that loads config with persona, checks ownership, and calls `syncFolder`. Uses a simple in-memory rate limit check (last trigger time stored per config ID).

Create `src/app/api/drive-sync/[id]/trigger/route.test.ts` with tests for:
- POST success — triggers sync (returns 200)
- POST ownership check (returns 403)

**Step 7: Write tests, implement, and test the status route**

Create `src/app/api/drive-sync/[id]/status/route.ts` — GET handler that loads config with persona, checks ownership, and returns sync status.

Create `src/app/api/drive-sync/[id]/status/route.test.ts` with tests for:
- GET success — returns status object (returns 200)
- GET ownership check (returns 403)

**Step 8: Commit**

```bash
git add src/app/api/drive-sync/
git commit -m "feat: add Drive sync API routes with RBAC and DoS controls"
```

---

## Task 7: Cron Endpoint

**Files:**
- Create: `src/app/api/drive-sync/cron/route.ts`
- Create: `src/app/api/drive-sync/cron/route.test.ts`

**Step 1: Write the failing tests**

Create `src/app/api/drive-sync/cron/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/server/db/client", () => ({
  prisma: {
    driveSyncConfig: { findMany: vi.fn() },
    knowledgeDocument: { findFirst: vi.fn(), create: vi.fn(), count: vi.fn() },
    account: { findFirst: vi.fn(), update: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

import { POST } from "./route";

describe("POST /api/drive-sync/cron", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DRIVE_SYNC_CRON_SECRET", "test_secret_value");
  });

  it("returns 500 when DRIVE_SYNC_CRON_SECRET is not set", async () => {
    vi.stubEnv("DRIVE_SYNC_CRON_SECRET", "");

    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync/cron"),
      {
        method: "POST",
        headers: { Authorization: "Bearer test_secret_value" },
      },
    );
    const res = await POST(req);
    expect(res.status).toBe(500);
  });

  it("returns 401 when bearer token is missing", async () => {
    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync/cron"),
      { method: "POST" },
    );
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 401 when bearer token is wrong", async () => {
    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync/cron"),
      {
        method: "POST",
        headers: { Authorization: "Bearer wrong_token" },
      },
    );
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 200 with valid bearer token", async () => {
    const { prisma } = await import("@/server/db/client");
    vi.mocked(prisma.driveSyncConfig.findMany).mockResolvedValue([]);

    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync/cron"),
      {
        method: "POST",
        headers: { Authorization: "Bearer test_secret_value" },
      },
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/drive-sync/cron/route.test.ts`
Expected: FAIL — module not found

**Step 3: Implement cron route**

Create `src/app/api/drive-sync/cron/route.ts`:

```typescript
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import { DriveSyncService } from "@/server/services/drive-sync";
import { DriveApiClientImpl } from "@/server/integrations/google/drive-api-client";
import { GoogleOAuthClientImpl } from "@/server/integrations/google/google-oauth-client";

function verifyBearerToken(request: NextRequest): boolean {
  const secret = process.env.DRIVE_SYNC_CRON_SECRET;
  if (!secret) return false;

  const authHeader = request.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;

  const token = authHeader.slice(7);
  if (token.length !== secret.length) return false;

  return timingSafeEqual(Buffer.from(token), Buffer.from(secret));
}

export async function POST(request: NextRequest) {
  const secret = process.env.DRIVE_SYNC_CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "Cron secret not configured" },
      { status: 500 },
    );
  }

  if (!verifyBearerToken(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const service = new DriveSyncService(
    prisma,
    new DriveApiClientImpl(),
    new GoogleOAuthClientImpl(
      process.env.GOOGLE_CLIENT_ID!,
      process.env.GOOGLE_CLIENT_SECRET!,
    ),
  );

  const results = await service.syncAllDue();

  return NextResponse.json({
    synced: results.length,
    results,
  });
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/drive-sync/cron/route.test.ts`
Expected: All 4 tests PASS

**Step 5: Commit**

```bash
git add src/app/api/drive-sync/cron/
git commit -m "feat: add cron endpoint for Drive sync with timing-safe auth"
```

---

## Task 8: Update Test Fixtures

Any existing test files that create mock `KnowledgeDocument` objects may need the new `driveFileId` and `lastSyncedAt` fields. Check and update:

**Files:**
- Modify: `src/server/services/knowledge-base.test.ts` (if it creates KnowledgeDocument fixtures)

**Step 1: Check if knowledge-base.test.ts needs updates**

Read `src/server/services/knowledge-base.test.ts` and check if any mock `KnowledgeDocument` objects need the new fields added.

**Step 2: Add missing fields to any fixtures**

Add `driveFileId: null` and `lastSyncedAt: null` to any existing `KnowledgeDocument` mock objects that create full model instances.

**Step 3: Run all tests**

Run: `pnpm vitest run`
Expected: All tests PASS

**Step 4: Commit (if changes were needed)**

```bash
git add -A
git commit -m "fix: update test fixtures with new KnowledgeDocument fields"
```

---

## Task 9: Drive Sync UI — Persona Detail Page

**Files:**
- Create: `src/components/drive-sync-config.tsx`
- Modify: `src/app/dashboard/personas/[id]/page.tsx`

**Step 1: Create the DriveSyncConfig component**

Create `src/components/drive-sync-config.tsx`:

```tsx
"use client";

import { useState } from "react";

interface SyncConfig {
  id: string;
  driveFolderId: string;
  driveFolderName: string | null;
  syncIntervalMin: number;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

interface DriveSyncConfigProps {
  personaId: string;
  initialConfigs: SyncConfig[];
}

function formatTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

const ERROR_LABELS: Record<string, string> = {
  TOKEN_EXPIRED: "Re-connect Google account",
  PERMISSION_DENIED: "No access to folder",
  RATE_LIMITED: "Rate limited — will retry",
  SYNC_ERROR: "Sync failed",
};

export function DriveSyncConfig({
  personaId,
  initialConfigs,
}: DriveSyncConfigProps) {
  const [configs, setConfigs] = useState(initialConfigs);
  const [showAdd, setShowAdd] = useState(false);
  const [folderId, setFolderId] = useState("");
  const [folderName, setFolderName] = useState("");
  const [interval, setInterval] = useState(360);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const addConfig = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/drive-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personaId,
          driveFolderId: folderId,
          driveFolderName: folderName || undefined,
          syncIntervalMin: interval,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "Failed to add folder");
        return;
      }
      const config = await res.json();
      setConfigs((prev) => [config, ...prev]);
      setShowAdd(false);
      setFolderId("");
      setFolderName("");
      setInterval(360);
    } catch {
      setError("Failed to add folder");
    } finally {
      setSaving(false);
    }
  };

  const triggerSync = async (configId: string) => {
    setSyncing(configId);
    try {
      await fetch(`/api/drive-sync/${configId}/trigger`, { method: "POST" });
    } catch {
      // Silently fail — user can check status
    } finally {
      setSyncing(null);
    }
  };

  const toggleEnabled = async (configId: string, enabled: boolean) => {
    try {
      const res = await fetch(`/api/drive-sync/${configId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (res.ok) {
        const updated = await res.json();
        setConfigs((prev) =>
          prev.map((c) => (c.id === configId ? updated : c)),
        );
      }
    } catch {
      // Silently fail
    }
  };

  const deleteConfig = async (configId: string) => {
    try {
      const res = await fetch(`/api/drive-sync/${configId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setConfigs((prev) => prev.filter((c) => c.id !== configId));
      }
    } catch {
      // Silently fail
    }
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">Drive Sync</h2>
        <button
          onClick={() => setShowAdd(true)}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          Add Folder
        </button>
      </div>

      {error && (
        <div className="mb-3 rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {showAdd && (
        <div className="mb-4 rounded-md border border-gray-200 bg-gray-50 p-4">
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Drive Folder ID
              </label>
              <input
                type="text"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                placeholder="e.g. 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Folder Name (optional)
              </label>
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="e.g. Campaign Docs"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Sync Interval
              </label>
              <select
                value={interval}
                onChange={(e) => setInterval(Number(e.target.value))}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              >
                <option value={60}>Every hour</option>
                <option value={180}>Every 3 hours</option>
                <option value={360}>Every 6 hours</option>
                <option value={720}>Every 12 hours</option>
                <option value={1440}>Daily</option>
                <option value={10080}>Weekly</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                onClick={addConfig}
                disabled={!folderId || saving}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? "Adding..." : "Add"}
              </button>
              <button
                onClick={() => setShowAdd(false)}
                className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {configs.length === 0 ? (
        <p className="text-sm text-gray-500">
          No Drive folders configured. Add a folder to sync documents
          automatically.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-3 py-2 font-medium text-gray-500">Folder</th>
                <th className="px-3 py-2 font-medium text-gray-500">
                  Interval
                </th>
                <th className="px-3 py-2 font-medium text-gray-500">
                  Last Synced
                </th>
                <th className="px-3 py-2 font-medium text-gray-500">Status</th>
                <th className="px-3 py-2 font-medium text-gray-500">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {configs.map((c) => (
                <tr key={c.id} className="border-b border-gray-50">
                  <td className="px-3 py-2 text-gray-700">
                    {c.driveFolderName ?? c.driveFolderId}
                  </td>
                  <td className="px-3 py-2 text-gray-700">
                    {c.syncIntervalMin < 60
                      ? `${c.syncIntervalMin}m`
                      : `${c.syncIntervalMin / 60}h`}
                  </td>
                  <td className="px-3 py-2 text-gray-500">
                    {c.lastSyncedAt ? formatTimeAgo(c.lastSyncedAt) : "Never"}
                  </td>
                  <td className="px-3 py-2">
                    {c.lastError ? (
                      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700">
                        {ERROR_LABELS[c.lastError] ?? c.lastError}
                      </span>
                    ) : c.enabled ? (
                      <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-700">
                        Active
                      </span>
                    ) : (
                      <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                        Disabled
                      </span>
                    )}
                  </td>
                  <td className="flex gap-2 px-3 py-2">
                    <button
                      onClick={() => triggerSync(c.id)}
                      disabled={syncing === c.id}
                      className="text-sm font-medium text-blue-600 hover:underline disabled:opacity-50"
                    >
                      {syncing === c.id ? "Syncing..." : "Sync Now"}
                    </button>
                    <button
                      onClick={() => toggleEnabled(c.id, !c.enabled)}
                      className="text-sm font-medium text-gray-600 hover:underline"
                    >
                      {c.enabled ? "Disable" : "Enable"}
                    </button>
                    <button
                      onClick={() => deleteConfig(c.id)}
                      className="text-sm font-medium text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
```

**Step 2: Add Drive Sync section to persona detail page**

In `src/app/dashboard/personas/[id]/page.tsx`, add:

1. Import the component at the top:
   ```typescript
   import { DriveSyncConfig } from "@/components/drive-sync-config";
   ```

2. Add a Prisma include for `driveSyncConfigs` in the persona query:
   ```typescript
   const persona = await prisma.persona.findUnique({
     where: { id },
     include: {
       agentInstances: { include: { workflowTemplate: true } },
       driveSyncConfigs: { orderBy: { createdAt: "desc" } },
     },
   });
   ```

3. Add a new section card after the "Agent Instances" section:
   ```tsx
   <div className="rounded-lg border border-gray-200 bg-white p-5">
     <DriveSyncConfig
       personaId={persona.id}
       initialConfigs={persona.driveSyncConfigs.map((c) => ({
         id: c.id,
         driveFolderId: c.driveFolderId,
         driveFolderName: c.driveFolderName,
         syncIntervalMin: c.syncIntervalMin,
         enabled: c.enabled,
         lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
         lastError: c.lastError,
       }))}
     />
   </div>
   ```

**Step 3: Run the dev server and verify**

Run: `pnpm dev`
Navigate to a persona detail page. Verify the Drive Sync section appears with "Add Folder" button.

**Step 4: Commit**

```bash
git add src/components/drive-sync-config.tsx "src/app/dashboard/personas/[id]/page.tsx"
git commit -m "feat: add Drive Sync UI section to persona detail page"
```

---

## Task 10: Final Verification

**Step 1: Run all tests**

Run: `pnpm vitest run`
Expected: All tests pass

**Step 2: Run TypeScript check**

Run: `pnpm tsc --noEmit`
Expected: No errors from new files (pre-existing errors in unrelated files are acceptable)

**Step 3: Run linting**

Run: `pnpm lint`
Expected: No new lint errors

**Step 4: Run dev server and smoke test**

Run: `pnpm dev`

Verify:
1. Navigate to `/dashboard/personas/[id]` — Drive Sync section visible
2. Click "Add Folder" — form appears
3. Fill in folder ID and click "Add" — config appears in table
4. Verify the API works: `curl -X GET http://localhost:3000/api/drive-sync?personaId=<id>` with auth cookie

**Step 5: Final commit (if any fixes needed)**

```bash
git add -A
git commit -m "fix: resolve final issues from Drive sync implementation"
```

---

Plan complete and saved to `docs/plans/2026-02-21-google-drive-auto-sync.md`.

**How would you like to execute this plan?**

1. **Metaswarm orchestrated execution** — 4-phase loop per work unit (IMPLEMENT → VALIDATE → ADVERSARIAL REVIEW → COMMIT) with independent quality gates, fresh adversarial reviewers, coverage enforcement, and pre-PR knowledge capture. More thorough and broader coverage, but uses more tokens and takes longer.

2. **Subagent-driven development** (`superpowers:subagent-driven-development`) — Dispatch subagents per task in this session with code review between tasks. Faster, lighter-weight, lower token cost.

3. **Parallel session** (`superpowers:executing-plans`) — Execute in a separate session with batch checkpoints. Good for long-running work you want isolated.