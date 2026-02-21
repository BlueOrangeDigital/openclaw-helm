# Integration Configuration Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Allow users to configure integration credentials through the dashboard, with encrypted DB persistence, health checks, and Google OAuth scope expansion.

**Architecture:** New `IntegrationCredential` Prisma model for encrypted credential storage. API routes for CRUD + health checks. Client component for inline card expansion with credential forms. Google integrations reuse NextAuth Account tokens. ToolProvider wired to pull credentials from DB before dispatching to adapters.

**Tech Stack:** Prisma, Next.js API routes, Zod validation, AES-256-GCM encryption, React client components, Tailwind CSS

**Design Review Revision Notes:** This plan addresses all blocking issues from the 5-agent design review gate (iteration 1). Key changes from v1:
- Added Task 3 (register GoogleAnalyticsAdapter) and Task 12 (wire ToolProvider to DB credentials)
- Security hardening: removed default dev key, added baseUrl SSRF protection, middleware protection for API routes, max-length validation, per-user rate limiting
- TDD compliance: added test steps to IntegrationCard (Task 9) and integrations page (Task 10)
- Fixed CredentialStore.delete() to preserve silent-no-op contract
- Added GOOGLE_INTEGRATIONS constant to shared validation module
- Decoupled health check side effect from PUT credentials route

---

### Task 1: Add IntegrationCredential model + enum to Prisma schema

**Files:**
- Modify: `prisma/schema.prisma`

**Step 1: Add the enum and model to schema**

Add after the `SharedState` model at the end of the file:

```prisma
enum IntegrationStatus {
  NOT_CONFIGURED
  CONNECTED
  FAILED
}

model IntegrationCredential {
  id             String            @id @default(cuid())
  userId         String            @map("user_id")
  integration    String
  encryptedCreds String            @map("encrypted_creds") @db.Text
  status         IntegrationStatus @default(NOT_CONFIGURED)
  lastCheckedAt  DateTime?         @map("last_checked_at")
  createdAt      DateTime          @default(now()) @map("created_at")
  updatedAt      DateTime          @updatedAt @map("updated_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, integration])
  @@map("integration_credentials")
}
```

Add the relation to the `User` model (after the `approvedDocs` line):

```prisma
  integrationCredentials IntegrationCredential[]
```

**Step 2: Generate client and push schema**

Run: `pnpm db:generate && pnpm db:push`
Expected: Schema synced, no errors

**Step 3: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat: add IntegrationCredential model for encrypted credential storage"
```

---

### Task 2: Refactor CredentialStore to use database

**Files:**
- Modify: `src/server/integrations/credential-store.ts`
- Modify: `src/server/integrations/credential-store.test.ts`

**Step 1: Write failing tests for DB-backed credential store**

Replace the test file. The new store takes a `PrismaClient` and uses the `integrationCredential` table. Mock Prisma using `vi.fn()` for all methods. Keep the encryption logic, replace the in-memory `Map` with Prisma queries.

Test cases:
- `store()` calls `prisma.integrationCredential.upsert()` with encrypted data
- `store()` updates existing record (upsert)
- `retrieve()` returns decrypted credentials from Prisma query
- `retrieve()` throws when `findUnique` returns null
- `delete()` calls `deleteMany()` (not `delete()`) so it does NOT throw on missing records — preserves existing silent-no-op contract
- `updateStatus()` calls `prisma.integrationCredential.update()` with status and timestamp
- Encrypted data passed to Prisma does not contain plaintext (verify the `encryptedCreds` arg in the mock call)
- Same credentials produce different ciphertext (unique IV) — verify two upsert calls have different `encryptedCreds` values
- Constructor throws `Error` if `CREDENTIAL_ENCRYPTION_KEY` env var is not set or malformed (no default dev key)
- Constructor accepts valid 64-char hex key

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/server/integrations/credential-store.test.ts`
Expected: FAIL

**Step 3: Implement DB-backed CredentialStore**

Modify `credential-store.ts`:

```typescript
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import type { PrismaClient, IntegrationStatus } from "@prisma/client";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

export class CredentialStore {
  private encryptionKey: Buffer;

  constructor(private readonly prisma: PrismaClient) {
    const keyHex = process.env.CREDENTIAL_ENCRYPTION_KEY;
    if (!keyHex || keyHex.length !== 64 || !/^[0-9a-f]+$/i.test(keyHex)) {
      throw new Error(
        "CREDENTIAL_ENCRYPTION_KEY must be a 64-character hex string",
      );
    }
    this.encryptionKey = Buffer.from(keyHex, "hex");
  }

  async store(
    userId: string,
    integration: string,
    credentials: Record<string, string>,
  ): Promise<void> {
    const encrypted = this.encrypt(JSON.stringify(credentials));
    await this.prisma.integrationCredential.upsert({
      where: { userId_integration: { userId, integration } },
      update: { encryptedCreds: encrypted, status: "NOT_CONFIGURED" },
      create: {
        userId,
        integration,
        encryptedCreds: encrypted,
        status: "NOT_CONFIGURED",
      },
    });
  }

  async retrieve(
    userId: string,
    integration: string,
  ): Promise<Record<string, string>> {
    const record = await this.prisma.integrationCredential.findUnique({
      where: { userId_integration: { userId, integration } },
    });
    if (!record) {
      throw new Error(
        `No credentials found for user "${userId}" integration "${integration}"`,
      );
    }
    return JSON.parse(this.decrypt(record.encryptedCreds));
  }

  async delete(userId: string, integration: string): Promise<void> {
    // Use deleteMany instead of delete to avoid throwing on missing records
    await this.prisma.integrationCredential.deleteMany({
      where: { userId, integration },
    });
  }

  async updateStatus(
    userId: string,
    integration: string,
    status: IntegrationStatus,
  ): Promise<void> {
    await this.prisma.integrationCredential.update({
      where: { userId_integration: { userId, integration } },
      data: { status, lastCheckedAt: new Date() },
    });
  }

  // encrypt() and decrypt() private methods — keep identical to current implementation
  private encrypt(plaintext: string): string {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, this.encryptionKey, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    const encrypted = Buffer.concat([
      cipher.update(plaintext, "utf8"),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();
    return Buffer.concat([iv, authTag, encrypted]).toString("base64");
  }

  private decrypt(data: string): string {
    const buf = Buffer.from(data, "base64");
    const iv = buf.subarray(0, IV_LENGTH);
    const authTag = buf.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const ciphertext = buf.subarray(IV_LENGTH + AUTH_TAG_LENGTH);
    const decipher = createDecipheriv(ALGORITHM, this.encryptionKey, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  }
}
```

Key changes from v1:
- Constructor requires `PrismaClient` argument
- Constructor throws if `CREDENTIAL_ENCRYPTION_KEY` is missing/malformed (no DEFAULT_DEV_KEY)
- `delete()` uses `deleteMany()` to preserve silent-no-op on missing records
- `updateStatus()` uses `IntegrationStatus` Prisma enum type instead of string literals
- Removed `getRawStorage()` — encryption tests verify mock call arguments instead

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/server/integrations/credential-store.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/server/integrations/credential-store.ts src/server/integrations/credential-store.test.ts
git commit -m "feat: refactor CredentialStore to DB persistence with security hardening"
```

---

### Task 3: Register GoogleAnalyticsAdapter + rename google-workspace to google

**Files:**
- Modify: `src/server/integrations/google/adapter.ts:4`
- Modify: `src/server/integrations/google/adapter.test.ts`
- Modify: `src/server/integrations/registry-setup.ts`
- Modify: `src/server/integrations/registry-setup.test.ts`

**Step 1: Rename adapter name field**

In `src/server/integrations/google/adapter.ts`, change:
```typescript
readonly name = "google-workspace";
```
to:
```typescript
readonly name = "google";
```

**Step 2: Register GoogleAnalyticsAdapter in registry-setup.ts**

Add import and registration:
```typescript
import { GoogleAnalyticsAdapter } from "./google-analytics/adapter";

// In the adapters array:
new GoogleAnalyticsAdapter(),
```

**Step 3: Update tests**

In `registry-setup.test.ts`:
- Change `"google-workspace"` to `"google"` in all assertions
- Add `expect(available).toContain("google-analytics")`
- Update `toHaveLength(7)` to `toHaveLength(8)`
- Add `expect(registry.getAdapter("google-analytics").name).toBe("google-analytics")`

In `adapter.test.ts` for google adapter:
- Update any assertions referencing `"google-workspace"` to `"google"`

**Step 4: Run tests**

Run: `pnpm vitest run src/server/integrations/google/ src/server/integrations/google-analytics/ src/server/integrations/registry-setup.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/server/integrations/google/ src/server/integrations/google-analytics/ src/server/integrations/registry-setup.ts src/server/integrations/registry-setup.test.ts
git commit -m "fix: rename google-workspace to google, register GoogleAnalyticsAdapter"
```

---

### Task 4: Add Zod validation schemas + shared constants for integration credentials

**Files:**
- Modify: `src/lib/validation.ts`
- Modify: `src/lib/validation.test.ts`

**Step 1: Write failing tests**

Test that each integration's credential schema validates correctly:
- `slack` requires `botToken` (string, min 1, max 2048)
- `apollo` requires `apiKey` (string, min 1, max 2048)
- `hubspot` requires `accessToken` (string, min 1, max 2048)
- `asana` requires `accessToken` (string, min 1, max 2048)
- `claude-code` requires `serviceApiKey` (min 1, max 2048), optional `baseUrl` (valid HTTPS URL, max 512)
- `web-research` optional `apiKey` (max 2048)
- Invalid integration name rejected
- `GOOGLE_INTEGRATIONS` contains `"google"` and `"google-analytics"`
- `getCredentialSchema()` returns `null` for Google integrations
- Rejects values exceeding max length
- `claude-code` baseUrl rejects non-HTTPS URLs
- `claude-code` baseUrl rejects localhost and private IPs

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/lib/validation.test.ts`
Expected: FAIL

**Step 3: Add schemas to validation.ts**

```typescript
export const INTEGRATION_NAMES = [
  "slack", "apollo", "hubspot", "google", "google-analytics",
  "asana", "claude-code", "web-research",
] as const;

export type IntegrationName = (typeof INTEGRATION_NAMES)[number];

export const GOOGLE_INTEGRATIONS: readonly IntegrationName[] = [
  "google",
  "google-analytics",
] as const;

export const IntegrationNameSchema = z.enum(INTEGRATION_NAMES);

/** Validates that a URL is HTTPS and not targeting private/internal networks. */
const safeHttpsUrl = z
  .string()
  .url()
  .max(512)
  .refine((url) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") return false;
      const hostname = parsed.hostname.toLowerCase();
      if (hostname === "localhost" || hostname === "127.0.0.1") return false;
      if (hostname.startsWith("10.")) return false;
      if (hostname.startsWith("192.168.")) return false;
      if (/^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) return false;
      if (hostname === "169.254.169.254") return false;
      if (hostname === "[::1]" || hostname === "0.0.0.0") return false;
      return true;
    } catch {
      return false;
    }
  }, "Must be a public HTTPS URL");

const credentialString = z.string().min(1).max(2048);

const integrationCredentialSchemas: Record<string, z.ZodType> = {
  slack: z.object({ botToken: credentialString }),
  apollo: z.object({ apiKey: credentialString }),
  hubspot: z.object({ accessToken: credentialString }),
  asana: z.object({ accessToken: credentialString }),
  "claude-code": z.object({
    serviceApiKey: credentialString,
    baseUrl: safeHttpsUrl.optional(),
  }),
  "web-research": z.object({
    apiKey: z.string().max(2048).optional(),
  }),
};

export function getCredentialSchema(integration: string): z.ZodType | null {
  return integrationCredentialSchemas[integration] ?? null;
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/lib/validation.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/validation.ts src/lib/validation.test.ts
git commit -m "feat: add Zod validation schemas with SSRF protection and max-length limits"
```

---

### Task 5: Add middleware protection for /api/integrations routes

**Files:**
- Modify: `src/middleware.ts`
- Modify or create: `src/middleware.test.ts`

**Step 1: Write failing test**

Test that `/api/integrations` and `/api/integrations/*` routes return 401 JSON when unauthenticated. Test that `/api/auth/*` and `/api/webhooks/*` are still allowed through.

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/middleware.test.ts`
Expected: FAIL

**Step 3: Update middleware**

Add protection for `/api/integrations` alongside the existing `/dashboard` check:

```typescript
// Protect /api/integrations/* routes — require authentication
if (pathname.startsWith("/api/integrations")) {
  if (!req.auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/middleware.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/middleware.ts src/middleware.test.ts
git commit -m "security: add middleware auth protection for /api/integrations routes"
```

---

### Task 6: Build GET /api/integrations route

**Files:**
- Create: `src/app/api/integrations/route.ts`
- Create: `src/app/api/integrations/route.test.ts`

**Step 1: Write failing tests**

Test cases:
- Returns all 8 integrations with status for authenticated user
- API-key integrations show status from `IntegrationCredential` table
- Google integrations show "CONNECTED" if Account table has Google tokens
- Google integrations show "NOT_CONFIGURED" if no Account tokens
- Returns 401 for unauthenticated (covered by middleware, but route also calls `requireAuth()`)

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/integrations/route.test.ts`
Expected: FAIL

**Step 3: Implement the route**

```typescript
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { INTEGRATION_NAMES, GOOGLE_INTEGRATIONS } from "@/lib/validation";

export async function GET() {
  const session = await requireAuth();
  const userId = session.user.id;

  const credentials = await prisma.integrationCredential.findMany({
    where: { userId },
    select: { integration: true, status: true, lastCheckedAt: true },
  });
  const credMap = new Map(credentials.map((c) => [c.integration, c]));

  const googleAccount = await prisma.account.findFirst({
    where: { userId, provider: "google" },
    select: { access_token: true },
  });
  const hasGoogleToken = !!googleAccount?.access_token;

  const integrations = INTEGRATION_NAMES.map((name) => {
    if ((GOOGLE_INTEGRATIONS as readonly string[]).includes(name)) {
      return {
        name,
        status: hasGoogleToken ? "CONNECTED" : "NOT_CONFIGURED",
        hasCredentials: hasGoogleToken,
        lastCheckedAt: null,
      };
    }
    const cred = credMap.get(name);
    return {
      name,
      status: cred?.status ?? "NOT_CONFIGURED",
      hasCredentials: !!cred,
      lastCheckedAt: cred?.lastCheckedAt ?? null,
    };
  });

  return NextResponse.json({ integrations });
}
```

Note: Uses `GOOGLE_INTEGRATIONS` imported from `@/lib/validation` — single source of truth, no duplication.

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/integrations/route.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/api/integrations/route.ts src/app/api/integrations/route.test.ts
git commit -m "feat: add GET /api/integrations with real status from DB"
```

---

### Task 7: Build PUT /api/integrations/[name]/credentials route

**Files:**
- Create: `src/app/api/integrations/[name]/credentials/route.ts`
- Create: `src/app/api/integrations/[name]/credentials/route.test.ts`

**Step 1: Write failing tests**

Test cases:
- Saves credentials for valid integration name, returns `{ name, status: "NOT_CONFIGURED" }`
- Validates credentials against integration-specific schema
- Returns 400 for invalid integration name
- Returns 400 for missing required fields
- Rejects Google integrations (managed by OAuth)
- Returns 401 for unauthenticated
- Rejects credential values exceeding max length
- Rejects non-HTTPS baseUrl for claude-code

Note: This route ONLY saves credentials and returns. It does NOT trigger a health check. The client calls the health endpoint separately.

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/integrations/\\[name\\]/credentials/route.test.ts`
Expected: FAIL

**Step 3: Implement the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import {
  IntegrationNameSchema,
  GOOGLE_INTEGRATIONS,
  getCredentialSchema,
} from "@/lib/validation";
import { CredentialStore } from "@/server/integrations/credential-store";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ name: string }> },
) {
  const session = await requireAuth();
  const { name } = await params;

  const nameResult = IntegrationNameSchema.safeParse(name);
  if (!nameResult.success) {
    return NextResponse.json(
      { error: "Invalid integration name" },
      { status: 400 },
    );
  }

  if ((GOOGLE_INTEGRATIONS as readonly string[]).includes(name)) {
    return NextResponse.json(
      { error: "Google integrations are configured via OAuth sign-in" },
      { status: 400 },
    );
  }

  const body = await request.json();
  const schema = getCredentialSchema(name);
  if (!schema) {
    return NextResponse.json(
      { error: "No credential schema for integration" },
      { status: 400 },
    );
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation error", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const store = new CredentialStore(prisma);
  await store.store(session.user.id, name, parsed.data);

  return NextResponse.json({ name, status: "NOT_CONFIGURED" });
}
```

Key change from v1: Health check side effect removed. The route only saves credentials and returns `NOT_CONFIGURED` status. Client calls `POST /api/integrations/[name]/health` separately.

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/integrations/\\[name\\]/credentials/route.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add "src/app/api/integrations/[name]/credentials/"
git commit -m "feat: add PUT /api/integrations/[name]/credentials (save only, no side effects)"
```

---

### Task 8: Build POST /api/integrations/[name]/health route

**Files:**
- Create: `src/app/api/integrations/[name]/health/route.ts`
- Create: `src/app/api/integrations/[name]/health/route.test.ts`

**Step 1: Write failing tests**

Test cases:
- Runs health check with stored credentials, returns CONNECTED
- Returns FAILED when health check fails
- For Google integrations, uses Account table tokens
- Returns 404 when no credentials stored
- Returns 404 for Google when no Account tokens
- Returns 400 for invalid integration name
- Returns 401 for unauthenticated
- Updates `lastCheckedAt` timestamp for non-Google integrations

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/integrations/\\[name\\]/health/route.test.ts`
Expected: FAIL

**Step 3: Implement the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { IntegrationNameSchema, GOOGLE_INTEGRATIONS } from "@/lib/validation";
import { CredentialStore } from "@/server/integrations/credential-store";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ name: string }> },
) {
  const session = await requireAuth();
  const { name } = await params;

  const nameResult = IntegrationNameSchema.safeParse(name);
  if (!nameResult.success) {
    return NextResponse.json(
      { error: "Invalid integration name" },
      { status: 400 },
    );
  }

  const store = new CredentialStore(prisma);
  let credentials: Record<string, string>;

  if ((GOOGLE_INTEGRATIONS as readonly string[]).includes(name)) {
    const account = await prisma.account.findFirst({
      where: { userId: session.user.id, provider: "google" },
      select: { access_token: true },
    });
    if (!account?.access_token) {
      return NextResponse.json(
        { error: "No Google account linked. Sign in with Google first." },
        { status: 404 },
      );
    }
    credentials = { accessToken: account.access_token };
  } else {
    try {
      credentials = await store.retrieve(session.user.id, name);
    } catch {
      return NextResponse.json(
        { error: "No credentials configured for this integration" },
        { status: 404 },
      );
    }
  }

  const registry = createDefaultRegistry();
  const adapter = registry.getAdapter(name);
  const healthy = await adapter.healthCheck(credentials);
  const status = healthy ? "CONNECTED" : "FAILED";

  if (!(GOOGLE_INTEGRATIONS as readonly string[]).includes(name)) {
    await store.updateStatus(session.user.id, name, status);
  }

  return NextResponse.json({ name, status, lastCheckedAt: new Date() });
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/integrations/\\[name\\]/health/route.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add "src/app/api/integrations/[name]/health/"
git commit -m "feat: add POST /api/integrations/[name]/health for on-demand health checks"
```

---

### Task 9: Build IntegrationCard client component (with tests)

**Files:**
- Create: `src/components/integration-card.tsx`
- Create: `src/components/integration-card.test.tsx`

**Step 1: Write failing tests**

Test the component renders correctly for each state using Vitest + React Testing Library:
- Renders integration name and status badge (NOT_CONFIGURED = gray, CONNECTED = green, FAILED = red)
- Expands inline form on click for non-Google integrations
- Shows "Connected via Google sign-in" for Google-managed integrations (no form)
- Shows correct credential input fields per integration
- Credential inputs use `type="password"`
- When `hasCredentials` is true, shows placeholder "Leave blank to keep existing"
- Save button calls `PUT /api/integrations/[name]/credentials` with form data
- Test Connection button calls `POST /api/integrations/[name]/health`
- Shows loading spinner during API calls
- Updates status badge after successful save/health check
- Shows error message on failed API call

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/components/integration-card.test.tsx`
Expected: FAIL

**Step 3: Build the component**

Client component interface:

```typescript
interface IntegrationField {
  key: string;
  label: string;
  required: boolean;
  type?: "text" | "password" | "url";
}

interface IntegrationCardProps {
  name: string;
  displayName: string;
  status: string;
  hasCredentials: boolean;
  lastCheckedAt: string | null;
  isGoogleManaged: boolean;
  fields: IntegrationField[];
}
```

Component behavior:
- Shows card with name + status badge
- Clicking card toggles inline expansion
- For Google: shows read-only "Connected via Google sign-in" message
- For API-key integrations: shows credential form with Save + Test Connection buttons
- Save calls `PUT /api/integrations/[name]/credentials`
- Test Connection calls `POST /api/integrations/[name]/health`
- Both buttons show loading state and update status badge on response
- Credential inputs are always `type="password"`, never pre-filled (write-only)
- When hasCredentials is true, placeholder says "Leave blank to keep existing"

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/components/integration-card.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add src/components/integration-card.tsx src/components/integration-card.test.tsx
git commit -m "feat: add IntegrationCard component with inline credential config"
```

---

### Task 10: Rewrite integrations page to use real data (with tests)

**Files:**
- Modify: `src/app/dashboard/integrations/page.tsx`
- Create: `src/app/dashboard/integrations/page.test.tsx`

**Step 1: Write failing tests**

Test the server component renders correctly:
- Renders all 8 integration cards
- Google cards show CONNECTED when Account tokens exist
- Google cards show NOT_CONFIGURED when no Account tokens
- API-key cards show status from IntegrationCredential table
- Page requires authentication (calls requireAuth)

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/dashboard/integrations/page.test.tsx`
Expected: FAIL

**Step 3: Rewrite the page**

Server component that:
1. Calls `requireAuth()` to get the session
2. Queries `IntegrationCredential` for the user
3. Checks `Account` table for Google tokens
4. Renders `IntegrationCard` components with real status data
5. Passes the correct field definitions per integration

Integration metadata (defined in the page):

```typescript
const INTEGRATIONS_CONFIG = [
  {
    name: "slack",
    displayName: "Slack",
    isGoogleManaged: false,
    fields: [
      { key: "botToken", label: "Bot Token", required: true, type: "password" as const },
    ],
  },
  {
    name: "apollo",
    displayName: "Apollo",
    isGoogleManaged: false,
    fields: [
      { key: "apiKey", label: "API Key", required: true, type: "password" as const },
    ],
  },
  {
    name: "hubspot",
    displayName: "HubSpot",
    isGoogleManaged: false,
    fields: [
      { key: "accessToken", label: "Access Token", required: true, type: "password" as const },
    ],
  },
  {
    name: "google",
    displayName: "Google Workspace",
    isGoogleManaged: true,
    fields: [],
  },
  {
    name: "google-analytics",
    displayName: "Google Analytics",
    isGoogleManaged: true,
    fields: [],
  },
  {
    name: "asana",
    displayName: "Asana",
    isGoogleManaged: false,
    fields: [
      { key: "accessToken", label: "Access Token", required: true, type: "password" as const },
    ],
  },
  {
    name: "claude-code",
    displayName: "Claude Code",
    isGoogleManaged: false,
    fields: [
      { key: "serviceApiKey", label: "Service API Key", required: true, type: "password" as const },
      { key: "baseUrl", label: "Base URL (HTTPS only)", required: false, type: "url" as const },
    ],
  },
  {
    name: "web-research",
    displayName: "Web Research",
    isGoogleManaged: false,
    fields: [
      { key: "apiKey", label: "API Key", required: false, type: "password" as const },
    ],
  },
];
```

**Step 4: Test manually**

Open `http://localhost:3000/dashboard/integrations`, verify:
- All 8 cards render
- Google cards show "Connected" or "Not Configured" based on account
- Clicking a non-Google card expands inline form
- Saving credentials shows status update
- Test Connection triggers health check

**Step 5: Run tests**

Run: `pnpm vitest run src/app/dashboard/integrations/`
Expected: PASS

**Step 6: Commit**

```bash
git add src/app/dashboard/integrations/
git commit -m "feat: rewrite integrations page with real status and inline config"
```

---

### Task 11: Delete old health endpoint + search for consumers

**Files:**
- Delete: `src/app/api/integrations/health/route.ts`

**Step 1: Search for references FIRST**

Search the entire codebase for any reference to `/api/integrations/health` or imports from the health route file. Check:
- Client-side fetch calls
- Server-side imports
- Test files
- Documentation

Run: `grep -r "integrations/health" src/ --include="*.ts" --include="*.tsx"`

If consumers are found, update them to use the new endpoints before deleting.

**Step 2: Remove the old hardcoded health endpoint**

The new `GET /api/integrations` and `POST /api/integrations/[name]/health` replace it.

**Step 3: Run full test suite**

Run: `pnpm vitest run`
Expected: PASS

**Step 4: Commit**

```bash
git add -A
git commit -m "chore: remove old integration health endpoint (replaced by new routes)"
```

---

### Task 12: Wire ToolProvider.handleToolCall() to pull credentials from DB

**Files:**
- Modify: `src/server/agents/tool-provider.ts`
- Modify: `src/server/agents/tool-provider.test.ts`
- Modify: `src/server/integrations/base-adapter.ts`
- Modify: `src/server/integrations/mcp-registry.ts`
- Modify: `src/server/integrations/mcp-registry.test.ts`

**Step 1: Write failing tests**

Test cases for ToolProvider:
- `handleToolCall()` retrieves credentials from CredentialStore before calling adapter
- `handleToolCall()` passes credentials to `adapter.callTool()`
- `handleToolCall()` throws descriptive error when credentials not found

Test cases for MCPRegistry:
- `callTool()` forwards credentials to `adapter.callTool()`

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/server/agents/tool-provider.test.ts src/server/integrations/mcp-registry.test.ts`
Expected: FAIL

**Step 3: Update BaseAdapter interface**

Add credentials parameter to `callTool`:

```typescript
abstract callTool(
  method: string,
  params: Record<string, unknown>,
  credentials?: Record<string, string>,
): Promise<unknown>;
```

**Step 4: Update MCPRegistry.callTool()**

Forward credentials to adapter:

```typescript
async callTool(
  name: string,
  method: string,
  params: Record<string, unknown>,
  credentials: Record<string, string>,
): Promise<unknown> {
  const adapter = this.getAdapter(name);
  return adapter.callTool(method, params, credentials);
}
```

**Step 5: Update ToolProvider.handleToolCall()**

Add userId parameter and credential retrieval:

```typescript
async handleToolCall(
  toolName: string,
  params: Record<string, unknown>,
  userId: string,
): Promise<unknown> {
  const [adapterName, methodName] = toolName.split(".");
  const credentials = await this.credentialStore.retrieve(userId, adapterName);
  const adapter = this.registry.getAdapter(adapterName);
  return adapter.callTool(methodName, params, credentials);
}
```

**Step 6: Update all adapter callTool() signatures to accept optional credentials parameter**

Each adapter's `callTool()` method should accept the optional `credentials` parameter. For adapters that use `this.credentials` (like `ClaudeCodeAdapter`, `GoogleWorkspaceAdapter`, `GoogleAnalyticsAdapter`), set `this.credentials = credentials` at the start of `callTool()` if provided.

**Step 7: Run tests to verify they pass**

Run: `pnpm vitest run src/server/agents/ src/server/integrations/mcp-registry.test.ts`
Expected: PASS

**Step 8: Commit**

```bash
git add src/server/agents/ src/server/integrations/base-adapter.ts src/server/integrations/mcp-registry.ts src/server/integrations/mcp-registry.test.ts
git commit -m "feat: wire ToolProvider to pull credentials from DB before adapter dispatch"
```

---

### Task 13: Expand Google OAuth scopes in auth config

**Files:**
- Modify: `src/lib/auth.ts`
- Modify: `src/lib/auth.test.ts`

**Step 1: Update Google provider config**

Change the Google provider from:

```typescript
Google({
  clientId: process.env.GOOGLE_CLIENT_ID!,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
}),
```

to:

```typescript
Google({
  clientId: process.env.GOOGLE_CLIENT_ID!,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
  authorization: {
    params: {
      scope: [
        "openid",
        "email",
        "profile",
        "https://www.googleapis.com/auth/drive",
        "https://www.googleapis.com/auth/documents",
        "https://www.googleapis.com/auth/spreadsheets",
        "https://www.googleapis.com/auth/analytics.readonly",
      ].join(" "),
      access_type: "offline",
      prompt: "consent",
    },
  },
}),
```

**Step 2: Update tests if needed**

Run: `pnpm vitest run src/lib/auth.test.ts`
Expected: PASS (or fix any assertions about the provider config)

**Step 3: Commit**

```bash
git add src/lib/auth.ts src/lib/auth.test.ts
git commit -m "feat: expand Google OAuth scopes for Workspace and Analytics access"
```

---

### Task 14: Run full test suite + coverage + lint

**Files:** None (verification only)

**Step 1: Run all tests**

Run: `pnpm vitest run`
Expected: All tests pass

**Step 2: Run coverage**

Run: `pnpm vitest run --coverage`
Expected: Meets 100% thresholds defined in `vitest.config.ts`

**Step 3: Run lint and typecheck**

Run: `pnpm lint && pnpm tsc --noEmit`
Expected: No errors

**Step 4: Manual smoke test**

1. Sign out and back in (to get new Google scopes)
2. Go to integrations page
3. Verify Google Workspace and Analytics show "Connected"
4. Configure Slack with a test bot token
5. Verify Save works, then Test Connection runs health check
6. Verify health check shows Connected or Failed status
