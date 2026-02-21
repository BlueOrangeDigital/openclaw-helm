# Integration Configuration Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Allow users to configure integration credentials through the dashboard, with encrypted DB persistence, health checks, and Google OAuth scope expansion.

**Architecture:** New `IntegrationCredential` Prisma model for encrypted credential storage. API routes for CRUD + health checks. Client component for inline card expansion with credential forms. Google integrations reuse NextAuth Account tokens.

**Tech Stack:** Prisma, Next.js API routes, Zod validation, AES-256-GCM encryption, React client components, Tailwind CSS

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

Replace the test file. The new store takes a `PrismaClient` and uses the `integrationCredential` table. Keep the encryption logic, replace the in-memory `Map` with Prisma queries.

Test cases:
- `store()` creates a new record with encrypted data
- `store()` updates existing record (upsert)
- `retrieve()` returns decrypted credentials
- `retrieve()` throws when not found
- `delete()` removes the record
- Encrypted data in DB is not plaintext

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/server/integrations/credential-store.test.ts`
Expected: FAIL

**Step 3: Implement DB-backed CredentialStore**

Modify `credential-store.ts`:
- Constructor takes `PrismaClient`
- `store()` → `prisma.integrationCredential.upsert()` with encrypted JSON
- `retrieve()` → `prisma.integrationCredential.findUnique()` + decrypt
- `delete()` → `prisma.integrationCredential.delete()`
- Keep `encrypt()` and `decrypt()` private methods unchanged
- Add `updateStatus()` method for health check results

```typescript
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const DEFAULT_DEV_KEY =
  "deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";

export class CredentialStore {
  private encryptionKey: Buffer;

  constructor(private readonly prisma: PrismaClient) {
    const keyHex = process.env.CREDENTIAL_ENCRYPTION_KEY ?? DEFAULT_DEV_KEY;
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
      create: { userId, integration, encryptedCreds: encrypted, status: "NOT_CONFIGURED" },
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
    await this.prisma.integrationCredential.delete({
      where: { userId_integration: { userId, integration } },
    });
  }

  async updateStatus(
    userId: string,
    integration: string,
    status: "NOT_CONFIGURED" | "CONNECTED" | "FAILED",
  ): Promise<void> {
    await this.prisma.integrationCredential.update({
      where: { userId_integration: { userId, integration } },
      data: { status, lastCheckedAt: new Date() },
    });
  }

  // encrypt() and decrypt() stay the same as current implementation
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/server/integrations/credential-store.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/server/integrations/credential-store.ts src/server/integrations/credential-store.test.ts
git commit -m "feat: refactor CredentialStore to use database persistence"
```

---

### Task 3: Rename google-workspace adapter to google

**Files:**
- Modify: `src/server/integrations/google/adapter.ts:4`
- Modify: `src/server/integrations/google/adapter.test.ts`
- Modify: `src/server/integrations/registry-setup.ts`
- Modify: `src/server/integrations/registry-setup.test.ts`

**Step 1: Rename adapter name field**

In `src/server/integrations/google/adapter.ts:4`, change:
```typescript
readonly name = "google-workspace";
```
to:
```typescript
readonly name = "google";
```

**Step 2: Update tests**

Update any assertions in `adapter.test.ts` and `registry-setup.test.ts` that reference `"google-workspace"` to `"google"`.

**Step 3: Run tests**

Run: `pnpm vitest run src/server/integrations/google/ src/server/integrations/registry-setup.test.ts`
Expected: PASS

**Step 4: Commit**

```bash
git add src/server/integrations/google/ src/server/integrations/registry-setup.ts src/server/integrations/registry-setup.test.ts
git commit -m "fix: rename google-workspace adapter to google to match workflow tool names"
```

---

### Task 4: Add Zod validation schemas for integration credentials

**Files:**
- Modify: `src/lib/validation.ts`
- Modify: `src/lib/validation.test.ts`

**Step 1: Write failing tests**

Test that each integration's credential schema validates correctly:
- `slack` requires `botToken`
- `apollo` requires `apiKey`
- `hubspot` requires `accessToken`
- `asana` requires `accessToken`
- `claude-code` requires `serviceApiKey`, optional `baseUrl`
- `web-research` optional `apiKey`
- Invalid integration name rejected

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/lib/validation.test.ts`
Expected: FAIL

**Step 3: Add schemas to validation.ts**

```typescript
export const INTEGRATION_NAMES = [
  "slack", "apollo", "hubspot", "google", "google-analytics",
  "asana", "claude-code", "web-research",
] as const;

export type IntegrationName = typeof INTEGRATION_NAMES[number];

const integrationCredentialSchemas: Record<string, z.ZodType> = {
  slack: z.object({ botToken: z.string().min(1) }),
  apollo: z.object({ apiKey: z.string().min(1) }),
  hubspot: z.object({ accessToken: z.string().min(1) }),
  asana: z.object({ accessToken: z.string().min(1) }),
  "claude-code": z.object({
    serviceApiKey: z.string().min(1),
    baseUrl: z.string().url().optional(),
  }),
  "web-research": z.object({ apiKey: z.string().optional() }),
};

export function getCredentialSchema(integration: string): z.ZodType | null {
  return integrationCredentialSchemas[integration] ?? null;
}

export const IntegrationNameSchema = z.enum(INTEGRATION_NAMES);
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/lib/validation.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/validation.ts src/lib/validation.test.ts
git commit -m "feat: add Zod validation schemas for integration credentials"
```

---

### Task 5: Build GET /api/integrations route

**Files:**
- Create: `src/app/api/integrations/route.ts`
- Create: `src/app/api/integrations/route.test.ts`
- Delete (or keep as redirect): `src/app/api/integrations/health/route.ts`

**Step 1: Write failing tests**

Test cases:
- Returns all 8 integrations with status for authenticated user
- API-key integrations show status from `IntegrationCredential` table
- Google integrations show "CONNECTED" if Account table has Google tokens
- Google integrations show "NOT_CONFIGURED" if no Account tokens
- Returns 401 for unauthenticated

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/integrations/route.test.ts`
Expected: FAIL

**Step 3: Implement the route**

```typescript
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { INTEGRATION_NAMES } from "@/lib/validation";

const GOOGLE_INTEGRATIONS = ["google", "google-analytics"];

export async function GET() {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    // Get stored credentials for API-key integrations
    const credentials = await prisma.integrationCredential.findMany({
      where: { userId },
      select: { integration: true, status: true, lastCheckedAt: true },
    });
    const credMap = new Map(credentials.map((c) => [c.integration, c]));

    // Check Google Account tokens
    const googleAccount = await prisma.account.findFirst({
      where: { userId, provider: "google" },
      select: { access_token: true, expires_at: true },
    });
    const hasGoogleToken = !!googleAccount?.access_token;

    const integrations = INTEGRATION_NAMES.map((name) => {
      if (GOOGLE_INTEGRATIONS.includes(name)) {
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
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/integrations/route.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/api/integrations/route.ts src/app/api/integrations/route.test.ts
git commit -m "feat: add GET /api/integrations with real status from DB"
```

---

### Task 6: Build PUT /api/integrations/[name]/credentials route

**Files:**
- Create: `src/app/api/integrations/[name]/credentials/route.ts`
- Create: `src/app/api/integrations/[name]/credentials/route.test.ts`

**Step 1: Write failing tests**

Test cases:
- Saves credentials for valid integration name
- Validates credentials against integration-specific schema
- Returns 400 for invalid integration name
- Returns 400 for missing required fields
- Rejects Google integrations (managed by OAuth)
- Runs health check after save and returns status
- Returns 401 for unauthenticated

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/integrations/[name]/credentials/route.test.ts`
Expected: FAIL

**Step 3: Implement the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { IntegrationNameSchema, getCredentialSchema } from "@/lib/validation";
import { CredentialStore } from "@/server/integrations/credential-store";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";

const GOOGLE_INTEGRATIONS = ["google", "google-analytics"];

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ name: string }> },
) {
  try {
    const session = await requireAuth();
    const { name } = await params;

    const nameResult = IntegrationNameSchema.safeParse(name);
    if (!nameResult.success) {
      return NextResponse.json({ error: "Invalid integration name" }, { status: 400 });
    }

    if (GOOGLE_INTEGRATIONS.includes(name)) {
      return NextResponse.json(
        { error: "Google integrations are configured via OAuth sign-in" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const schema = getCredentialSchema(name);
    if (!schema) {
      return NextResponse.json({ error: "No credential schema for integration" }, { status: 400 });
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

    // Run health check
    const registry = createDefaultRegistry();
    const adapter = registry.getAdapter(name);
    const healthy = await adapter.healthCheck(parsed.data);
    const status = healthy ? "CONNECTED" : "FAILED";
    await store.updateStatus(session.user.id, name, status);

    return NextResponse.json({ name, status, lastCheckedAt: new Date() });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/integrations/[name]/credentials/route.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/api/integrations/[name]/
git commit -m "feat: add PUT /api/integrations/[name]/credentials with validation and health check"
```

---

### Task 7: Build POST /api/integrations/[name]/health route

**Files:**
- Create: `src/app/api/integrations/[name]/health/route.ts`
- Create: `src/app/api/integrations/[name]/health/route.test.ts`

**Step 1: Write failing tests**

Test cases:
- Runs health check with stored credentials, returns CONNECTED
- Returns FAILED when health check fails
- For Google integrations, uses Account table tokens
- Returns 404 when no credentials stored
- Returns 401 for unauthenticated

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/integrations/[name]/health/route.test.ts`
Expected: FAIL

**Step 3: Implement the route**

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { IntegrationNameSchema } from "@/lib/validation";
import { CredentialStore } from "@/server/integrations/credential-store";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";

const GOOGLE_INTEGRATIONS = ["google", "google-analytics"];

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ name: string }> },
) {
  try {
    const session = await requireAuth();
    const { name } = await params;

    const nameResult = IntegrationNameSchema.safeParse(name);
    if (!nameResult.success) {
      return NextResponse.json({ error: "Invalid integration name" }, { status: 400 });
    }

    let credentials: Record<string, string>;

    if (GOOGLE_INTEGRATIONS.includes(name)) {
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
      const store = new CredentialStore(prisma);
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

    if (!GOOGLE_INTEGRATIONS.includes(name)) {
      const store = new CredentialStore(prisma);
      await store.updateStatus(session.user.id, name, status);
    }

    return NextResponse.json({ name, status, lastCheckedAt: new Date() });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/integrations/[name]/health/route.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/api/integrations/[name]/health/
git commit -m "feat: add POST /api/integrations/[name]/health for on-demand health checks"
```

---

### Task 8: Build IntegrationCard client component

**Files:**
- Create: `src/components/integration-card.tsx`

**Step 1: Build the component**

Client component that:
- Shows integration name, icon, and status badge (colored by state)
- Expands inline on click to show credential form fields
- For Google integrations, shows "Connected via Google sign-in" (no form)
- Save button calls `PUT /api/integrations/[name]/credentials`
- Test Connection button calls `POST /api/integrations/[name]/health`
- Credential inputs use `type="password"` (write-only, never pre-filled)
- Shows loading state during API calls
- Updates status badge after save/health check

Integration field definitions (passed as props):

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
  icon: React.ComponentType<{ className?: string }>;
  status: string;
  lastCheckedAt: string | null;
  isGoogleManaged: boolean;
  fields: IntegrationField[];
}
```

**Step 2: Commit**

```bash
git add src/components/integration-card.tsx
git commit -m "feat: add IntegrationCard component with inline credential config"
```

---

### Task 9: Rewrite integrations page to use real data

**Files:**
- Modify: `src/app/dashboard/integrations/page.tsx`

**Step 1: Rewrite the page**

Change from static cards to server component that:
1. Calls `requireAuth()` to get the session
2. Queries `IntegrationCredential` for the user
3. Checks `Account` table for Google tokens
4. Renders `IntegrationCard` components with real status data
5. Passes the correct field definitions per integration

Integration metadata (defined in the page):

```typescript
const INTEGRATIONS = [
  {
    name: "slack",
    displayName: "Slack",
    icon: MessageSquare,
    isGoogleManaged: false,
    fields: [{ key: "botToken", label: "Bot Token", required: true, type: "password" }],
  },
  {
    name: "apollo",
    displayName: "Apollo",
    icon: Search,
    isGoogleManaged: false,
    fields: [{ key: "apiKey", label: "API Key", required: true, type: "password" }],
  },
  {
    name: "hubspot",
    displayName: "HubSpot",
    icon: Database,
    isGoogleManaged: false,
    fields: [{ key: "accessToken", label: "Access Token", required: true, type: "password" }],
  },
  {
    name: "google",
    displayName: "Google Workspace",
    icon: Mail,
    isGoogleManaged: true,
    fields: [],
  },
  {
    name: "google-analytics",
    displayName: "Google Analytics",
    icon: BarChart3,
    isGoogleManaged: true,
    fields: [],
  },
  {
    name: "asana",
    displayName: "Asana",
    icon: CheckSquare,
    isGoogleManaged: false,
    fields: [{ key: "accessToken", label: "Access Token", required: true, type: "password" }],
  },
  {
    name: "claude-code",
    displayName: "Claude Code",
    icon: Code,
    isGoogleManaged: false,
    fields: [
      { key: "serviceApiKey", label: "Service API Key", required: true, type: "password" },
      { key: "baseUrl", label: "Base URL", required: false, type: "url" },
    ],
  },
  {
    name: "web-research",
    displayName: "Web Research",
    icon: Globe,
    isGoogleManaged: false,
    fields: [{ key: "apiKey", label: "API Key", required: false, type: "password" }],
  },
];
```

**Step 2: Test manually**

Open `http://localhost:3000/dashboard/integrations`, verify:
- All 8 cards render
- Google cards show "Connected" or "Not Configured" based on account
- Clicking a non-Google card expands inline form
- Saving credentials shows status update

**Step 3: Commit**

```bash
git add src/app/dashboard/integrations/page.tsx
git commit -m "feat: rewrite integrations page with real status and inline config"
```

---

### Task 10: Expand Google OAuth scopes in auth config

**Files:**
- Modify: `src/lib/auth.ts:34-37`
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

### Task 11: Delete old health endpoint

**Files:**
- Delete: `src/app/api/integrations/health/route.ts`

**Step 1: Remove the old hardcoded health endpoint**

The new `GET /api/integrations` replaces it.

**Step 2: Search for references**

Check if anything imports or calls `/api/integrations/health`. Update or remove references.

**Step 3: Run full test suite**

Run: `pnpm vitest run`
Expected: PASS

**Step 4: Commit**

```bash
git add -A
git commit -m "chore: remove hardcoded integration health endpoint (replaced by GET /api/integrations)"
```

---

### Task 12: Run full test suite + coverage check

**Files:** None (verification only)

**Step 1: Run all tests**

Run: `pnpm vitest run`
Expected: All tests pass

**Step 2: Run coverage**

Run: `pnpm vitest run --coverage`
Expected: Meets thresholds in `.coverage-thresholds.json`

**Step 3: Run lint and typecheck**

Run: `pnpm lint && pnpm typecheck`
Expected: No errors

**Step 4: Manual smoke test**

1. Sign out and back in (to get new Google scopes)
2. Go to integrations page
3. Verify Google Workspace and Analytics show "Connected"
4. Configure Slack with a test bot token
5. Verify health check runs and shows Connected or Failed
