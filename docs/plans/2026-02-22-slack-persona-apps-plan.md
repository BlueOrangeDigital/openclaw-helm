# Per-Persona Slack Apps Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Enable users to create dedicated Slack apps per persona with full bidirectional agentic chat, thread-per-workflow organization, and automated app lifecycle management.

**Architecture:** Extract the chat agentic loop into a shared `ChatService`, add Prisma models for Slack app lifecycle (`SlackApp`, `SlackThreadMapping`, `SlackUserMapping`, `SlackWorkspaceConfig`), create a `SlackManifestService` for programmatic app creation via Slack's Manifest API, and build an Events API handler that routes Slack messages through the existing chat system with streamed responses back to Slack.

**Tech Stack:** Next.js 15 (App Router + `after()`), Prisma, `@slack/web-api`, AES-256-GCM encryption, Zod validation, Vitest + 100% coverage

**Design Doc:** `docs/plans/2026-02-22-slack-persona-apps-design.md`
**GitHub Issue:** #8

**Scope note:** This plan covers backend API implementation only. Frontend UI (persona "Connect to Slack" button, admin workspace config page, OAuth redirect flow) is a separate follow-on ticket. DoD items are verifiable via API calls and Slack interaction.

**Assumes:** Next.js 15 with `after()` API available. No `after()` fallback is implemented — if deploying to older Next.js, a queue-based fallback would be needed as a separate task.

---

## Task 1: Prisma Schema — New Models + ChatConversation Migration

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<auto>/migration.sql` (via `prisma migrate dev`)

**DoD:** New models exist in DB, `ChatConversation.agentInstanceId` is nullable with new `personaId` FK.

**Step 1: Add SlackAppStatus enum and SlackApp model**

Add after the `IntegrationStatus` enum (line ~351):

```prisma
enum SlackAppStatus {
  PENDING_INSTALL
  ACTIVE
  FAILED
  DELETED
}

model SlackApp {
  id            String         @id @default(cuid())
  personaId     String         @unique @map("persona_id")
  slackAppId    String         @map("slack_app_id")
  clientId      String         @map("client_id") @db.Text
  clientSecret  String         @map("client_secret") @db.Text
  signingSecret String         @map("signing_secret") @db.Text
  botToken      String?        @map("bot_token") @db.Text
  botUserId     String?        @map("bot_user_id")
  channelId     String?        @map("channel_id")
  channelName   String?        @map("channel_name")
  oauthState    String?        @map("oauth_state")
  oauthStateExpiresAt DateTime? @map("oauth_state_expires_at")
  status        SlackAppStatus @default(PENDING_INSTALL)
  createdAt     DateTime       @default(now()) @map("created_at")
  updatedAt     DateTime       @updatedAt @map("updated_at")

  persona        Persona              @relation(fields: [personaId], references: [id], onDelete: Cascade)
  threadMappings SlackThreadMapping[]

  @@map("slack_apps")
}
```

**Step 2: Add SlackThreadMapping model**

```prisma
model SlackThreadMapping {
  id              String   @id @default(cuid())
  slackAppId      String   @map("slack_app_id")
  threadTs        String   @map("thread_ts")
  channelId       String   @map("channel_id")
  conversationId  String   @map("conversation_id")
  agentInstanceId String?  @map("agent_instance_id")
  createdAt       DateTime @default(now()) @map("created_at")

  slackApp      SlackApp          @relation(fields: [slackAppId], references: [id], onDelete: Cascade)
  conversation  ChatConversation  @relation(fields: [conversationId], references: [id], onDelete: Cascade)
  agentInstance AgentInstance?    @relation(fields: [agentInstanceId], references: [id])

  @@unique([slackAppId, threadTs, channelId])
  @@index([conversationId])
  @@map("slack_thread_mappings")
}
```

**Step 3: Add SlackUserMapping model**

```prisma
model SlackUserMapping {
  id               String   @id @default(cuid())
  slackUserId      String   @map("slack_user_id")
  slackWorkspaceId String   @map("slack_workspace_id")
  userId           String   @map("user_id")
  slackEmail       String   @map("slack_email")
  resolvedAt       DateTime @default(now()) @map("resolved_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([slackUserId, slackWorkspaceId])
  @@map("slack_user_mappings")
}
```

**Step 4: Add SlackWorkspaceConfig model**

```prisma
model SlackWorkspaceConfig {
  id            String    @id @default(cuid())
  userId        String?   @map("user_id")
  workspaceId   String    @unique @map("workspace_id")
  workspaceName String    @map("workspace_name")
  configToken   String    @map("config_token") @db.Text
  refreshToken  String    @map("refresh_token") @db.Text
  tokenExpiresAt DateTime @map("token_expires_at")
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")

  admin User? @relation(fields: [userId], references: [id], onDelete: SetNull)

  @@map("slack_workspace_configs")
}
```

**Step 5: Modify ChatConversation — make agentInstanceId nullable, add personaId**

Change `ChatConversation` (currently line 369):

```prisma
model ChatConversation {
  id              String   @id @default(cuid())
  agentInstanceId String?  @map("agent_instance_id")
  personaId       String?  @map("persona_id")
  userId          String   @map("user_id")
  title           String
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  agentInstance    AgentInstance?     @relation(fields: [agentInstanceId], references: [id], onDelete: Cascade)
  persona          Persona?           @relation(fields: [personaId], references: [id], onDelete: Cascade)
  user             User               @relation(fields: [userId], references: [id], onDelete: Cascade)
  messages         ChatMessage[]
  slackThreadMappings SlackThreadMapping[]

  @@index([agentInstanceId])
  @@index([personaId])
  @@index([userId])
  @@map("chat_conversations")
}
```

**Step 5b: Make CostEvent.agentInstanceId nullable**

The existing `CostEvent` requires `agentInstanceId`, but general persona chat (no campaign) has no `AgentInstance`. Change in CostEvent model:

```prisma
agentInstanceId    String?  @map("agent_instance_id")
// ...
agentInstance AgentInstance? @relation(fields: [agentInstanceId], references: [id])
```

**Step 6: Add inverse relations to existing models**

On `User` model, add:
```prisma
slackUserMappings      SlackUserMapping[]
slackWorkspaceConfigs  SlackWorkspaceConfig[]
```

On `Persona` model, add:
```prisma
slackApp           SlackApp?
chatConversations  ChatConversation[]
```

On `AgentInstance` model, add:
```prisma
slackThreadMappings SlackThreadMapping[]
```

**Step 7: Run migration**

```bash
pnpm prisma migrate dev --name add-slack-persona-apps
pnpm prisma generate
```

**Step 8: Verify existing tests still pass**

```bash
pnpm vitest run
```

**Step 9: Commit**

```bash
git add prisma/
git commit -m "feat(schema): add Slack persona app models and ChatConversation migration"
```

---

## Task 2: Zod Validation Schemas for Slack Features

**Files:**
- Modify: `src/lib/validation.ts`
- Create: `src/lib/validation-slack.test.ts`

**DoD:** Zod schemas for all new Slack API payloads, 100% test coverage.

**Step 1: Write failing tests**

Create `src/lib/validation-slack.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import {
  SlackWorkspaceConfigSchema,
  SlackOAuthCallbackSchema,
  SlackEventPayloadSchema,
} from "../validation";

describe("SlackWorkspaceConfigSchema", () => {
  it("accepts valid config token + refresh token", () => {
    const result = SlackWorkspaceConfigSchema.safeParse({
      configToken: "xoxe.xoxp-1-abc123",
      refreshToken: "xoxe-1-abc123",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty config token", () => {
    const result = SlackWorkspaceConfigSchema.safeParse({
      configToken: "",
      refreshToken: "xoxe-1-abc123",
    });
    expect(result.success).toBe(false);
  });
});

describe("SlackOAuthCallbackSchema", () => {
  it("accepts valid code + state", () => {
    const result = SlackOAuthCallbackSchema.safeParse({
      code: "abc123",
      state: "deadbeef01234567deadbeef01234567",
    });
    expect(result.success).toBe(true);
  });

  it("rejects missing state", () => {
    const result = SlackOAuthCallbackSchema.safeParse({ code: "abc123" });
    expect(result.success).toBe(false);
  });
});

describe("SlackEventPayloadSchema", () => {
  it("accepts url_verification challenge", () => {
    const result = SlackEventPayloadSchema.safeParse({
      type: "url_verification",
      challenge: "test-challenge-string",
    });
    expect(result.success).toBe(true);
  });

  it("accepts event_callback with message event", () => {
    const result = SlackEventPayloadSchema.safeParse({
      type: "event_callback",
      api_app_id: "A123",
      team_id: "T123",
      event: {
        type: "message",
        user: "U123",
        text: "Hello Jason",
        channel: "C123",
        ts: "1705894800.000100",
        thread_ts: "1705894800.000001",
      },
    });
    expect(result.success).toBe(true);
  });

  it("accepts message event without thread_ts (new thread)", () => {
    const result = SlackEventPayloadSchema.safeParse({
      type: "event_callback",
      api_app_id: "A123",
      team_id: "T123",
      event: {
        type: "message",
        user: "U123",
        text: "Hello",
        channel: "C123",
        ts: "1705894800.000100",
      },
    });
    expect(result.success).toBe(true);
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
pnpm vitest run src/lib/validation-slack.test.ts
```
Expected: FAIL — schemas don't exist yet.

**Step 3: Implement schemas in `src/lib/validation.ts`**

Add to `validation.ts`:

```typescript
// Slack workspace configuration
export const SlackWorkspaceConfigSchema = z.object({
  configToken: z.string().min(1, "Config token is required"),
  refreshToken: z.string().min(1, "Refresh token is required"),
});
export type SlackWorkspaceConfig = z.infer<typeof SlackWorkspaceConfigSchema>;

// Slack OAuth callback
export const SlackOAuthCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});
export type SlackOAuthCallback = z.infer<typeof SlackOAuthCallbackSchema>;

// Slack Events API payload
const SlackMessageEventSchema = z.object({
  type: z.literal("message"),
  user: z.string(),
  text: z.string(),
  channel: z.string(),
  ts: z.string(),
  thread_ts: z.string().optional(),
  bot_id: z.string().optional(),
});

export const SlackEventPayloadSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("url_verification"),
    challenge: z.string(),
  }),
  z.object({
    type: z.literal("event_callback"),
    api_app_id: z.string(),
    team_id: z.string(),
    event: SlackMessageEventSchema,
  }),
]);
export type SlackEventPayload = z.infer<typeof SlackEventPayloadSchema>;
```

**Step 4: Run tests to verify they pass**

```bash
pnpm vitest run src/lib/validation-slack.test.ts
```

**Step 5: Commit**

```bash
git add src/lib/validation.ts src/lib/validation-slack.test.ts
git commit -m "feat: add Zod schemas for Slack persona app payloads"
```

---

## Task 3: SlackWorkspaceConfig API Route

**Files:**
- Create: `src/app/api/workspace/slack-config/route.ts`
- Create: `src/app/api/workspace/slack-config/route.test.ts`

**DoD:** ADMIN-only endpoint to store workspace config tokens, encrypted via CredentialStore pattern. 100% coverage.

**Step 1: Write failing tests**

Test cases:
- POST with valid tokens → 200, stores encrypted tokens, returns workspace info
- POST without ADMIN role → 403
- POST without auth → 401
- POST with invalid tokens (Slack API rejects) → 400
- GET returns current config status (connected/not configured)

**Step 2: Implement route**

Pattern: follows `src/app/api/integrations/[name]/credentials/route.ts` for structure.
- `requireRole("ADMIN")` for auth (from `src/lib/auth.ts`)
- Validate body with `SlackWorkspaceConfigSchema`
- Encrypt `configToken` and `refreshToken` via CredentialStore encryption helpers
- Call Slack `auth.test` with the config token to validate + extract `team_id`, `team` name
- Upsert `SlackWorkspaceConfig` by `workspaceId`
- Return `{ workspaceId, workspaceName, status: "connected" }`

**Step 3: Run tests, verify pass**

**Step 4: Commit**

```bash
git commit -m "feat: add ADMIN-only Slack workspace config endpoint"
```

---

## Task 4: SlackManifestService — App Lifecycle

**Files:**
- Create: `src/server/services/slack-manifest.ts`
- Create: `src/server/services/slack-manifest.test.ts`

**DoD:** Service can create, update, and delete Slack apps via Manifest API with token auto-rotation. 100% coverage.

**Step 1: Write failing tests**

Test cases:
- `createApp(persona)` → calls `apps.manifest.create` with correct manifest, stores `SlackApp`
- `createApp` auto-rotates token if near expiry
- `createApp` throws if no workspace config exists
- `deleteApp(slackAppId)` → calls `apps.manifest.delete`, updates status to DELETED
- `updateApp(slackAppId, changes)` → calls `apps.manifest.update`
- `getConfigToken()` → returns token if fresh, rotates if near expiry
- `getConfigToken()` throws if rotation fails (refresh token revoked)
- `generateOAuthUrl(slackApp)` → returns correct URL with state parameter
- Manifest JSON includes all required scopes, event subscriptions, interactivity URL

**Step 2: Implement service**

```typescript
export class SlackManifestService {
  constructor(
    private prisma: PrismaClient,
    private credentialStore: CredentialStore
  ) {}

  async createApp(persona: { id: string; name: string; avatarUrl?: string | null }): Promise<SlackApp>
  async deleteApp(slackAppId: string): Promise<void>
  async updateApp(slackAppId: string, changes: Partial<ManifestDisplayInfo>): Promise<void>
  async getConfigToken(): Promise<string>  // auto-rotates
  generateOAuthUrl(slackApp: SlackApp): string
  buildManifest(persona: { name: string; avatarUrl?: string | null }): SlackManifest
}
```

Key implementation details:
- `buildManifest()` — returns JSON manifest with all scopes from design doc, `request_url` pointing to `process.env.NEXT_PUBLIC_APP_URL + /api/webhooks/slack/events`
- `getConfigToken()` — loads `SlackWorkspaceConfig`, checks `tokenExpiresAt > now + 30min`, rotates via `tooling.tokens.rotate` if needed
- `createApp()` — calls Slack API `apps.manifest.create`, stores response `app_id`, `credentials.client_id`, `credentials.client_secret`, `credentials.signing_secret` (all encrypted) in new `SlackApp` record
- `generateOAuthUrl()` — builds `https://slack.com/oauth/v2/authorize?client_id=...&scope=...&state=...` with cryptographic state stored on `SlackApp.oauthState`

Mock `fetch` for Slack API calls in tests (the Manifest API uses HTTP, not the `@slack/web-api` SDK).

**Step 3: Run tests, verify pass**

**Step 4: Commit**

```bash
git commit -m "feat: add SlackManifestService for app lifecycle management"
```

---

## Task 5: Persona Slack App Creation Route + OAuth Callback

**Files:**
- Create: `src/app/api/personas/[id]/slack-app/route.ts`
- Create: `src/app/api/personas/[id]/slack-app/route.test.ts`
- Create: `src/app/api/integrations/slack/oauth/callback/route.ts`
- Create: `src/app/api/integrations/slack/oauth/callback/route.test.ts`

**DoD:** User can create a Slack app for a persona and complete OAuth install. Channel auto-created. 100% coverage.

**Step 1: Write failing tests for POST `/api/personas/[id]/slack-app`**

Test cases:
- POST → creates Slack app via ManifestService, returns OAuth URL
- POST with non-owned persona → 403
- POST when workspace config not set up → 400 with helpful message
- POST when SlackApp already exists (ACTIVE) → 409
- POST when SlackApp exists (PENDING_INSTALL) → returns existing OAuth URL
- GET → returns current SlackApp status

**Step 2: Implement persona slack-app route**

```typescript
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await requireAuth();
  // Validate persona ownership
  // Call slackManifestService.createApp(persona)
  // Generate OAuth URL with state
  // Return { oauthUrl, slackApp: { id, status } }
}
```

**Step 3: Write failing tests for OAuth callback**

Test cases:
- GET with valid code + state → exchanges for bot token, creates channel, activates app
- GET with invalid state → 403
- GET with expired state (>10 min) → 403
- GET with valid state but Slack API error → 500, SlackApp stays PENDING_INSTALL
- Channel name collision → appends `-2`

**Step 4: Implement OAuth callback route**

```typescript
export async function GET(req: Request) {
  const { code, state } = SlackOAuthCallbackSchema.parse(Object.fromEntries(url.searchParams));
  // Find SlackApp by oauthState, verify not expired
  // Exchange code for token via oauth.v2.access
  // Store botToken (encrypted), botUserId
  // Create channel via conversations.create with collision handling
  // Update Persona.slackChannelId
  // Post welcome message
  // Set SlackApp status → ACTIVE
  // Redirect to /dashboard/personas/{id}
}
```

**Step 5: Run tests, verify pass**

**Step 6: Commit**

```bash
git commit -m "feat: add persona Slack app creation and OAuth callback routes"
```

---

## Task 6: ChatService Extraction (Refactor)

**Files:**
- Create: `src/server/services/chat-service.ts`
- Create: `src/server/services/chat-service.test.ts`
- Modify: `src/app/api/agents/[id]/chat/route.ts` (slim down to use ChatService)

**DoD:** Agentic loop extracted into `ChatService` with callback API. Existing chat route works identically. 100% coverage on ChatService.

This is the highest-risk refactor — it touches the core chat functionality. Existing behavior must be preserved exactly.

**Step 1: Write failing tests for ChatService**

Test the callback-based API:

```typescript
describe("ChatService", () => {
  it("processes a message and fires onTextChunk callbacks", async () => {
    const chunks: string[] = [];
    await chatService.processMessage({
      personaId: "persona-1",
      agentInstanceId: "agent-1",
      conversationId: "conv-1",
      userId: "user-1",
      message: "Hello",
      onTextChunk: (text) => chunks.push(text),
      onToolCall: vi.fn(),
      onToolResult: vi.fn(),
      onDone: vi.fn(),
    });
    expect(chunks.length).toBeGreaterThan(0);
  });

  it("creates new conversation when conversationId is null", ...);
  it("fires onToolCall and onToolResult for tool use", ...);
  it("fires onDone with conversationId and tokensUsed", ...);
  it("persists messages to ChatMessage table", ...);
  it("records cost events", ...);
  it("limits iterations to 10", ...);
  it("handles general persona chat (agentInstanceId null)", ...);
  it("includes user profile in system prompt", ...);
  it("includes active campaigns summary", ...);
});
```

**Step 2: Implement ChatService**

Extract from `src/app/api/agents/[id]/chat/route.ts` lines ~80-480:

```typescript
export interface ChatCallbacks {
  onTextChunk: (text: string) => void;
  onToolCall: (name: string, input: Record<string, unknown>) => void;
  onToolResult: (name: string, result: unknown) => void;
  onToolError: (name: string, error: string) => void;
  onDone: (result: { conversationId: string; tokensUsed: { input: number; output: number } }) => void;
}

export interface ProcessMessageInput {
  personaId: string;
  agentInstanceId: string | null;
  conversationId: string | null;
  userId: string;
  message: string;
}

export class ChatService {
  constructor(
    private prisma: PrismaClient,
    private toolProvider: ToolProvider,
    private costTrackingService: CostTrackingService
  ) {}

  async processMessage(input: ProcessMessageInput, callbacks: ChatCallbacks): Promise<void> {
    // 1. Load persona + agent instance (if provided) + user profile
    // 2. Get or create conversation
    // 3. Save user message
    // 4. Load history
    // 5. Build system prompt (reuse buildChatSystemPrompt)
    // 6. Get tools from connected integrations
    // 7. Agentic loop (max 10 iterations):
    //    - Call Claude API
    //    - Stream text blocks → callbacks.onTextChunk
    //    - Handle tool calls → callbacks.onToolCall, execute, callbacks.onToolResult
    //    - Continue if tool_use stop reason
    // 8. Save assistant message
    // 9. Track cost → callbacks.onDone
  }
}
```

**Step 3: Slim down existing chat route**

Replace the inlined loop in `route.ts` with:

```typescript
// In POST handler:
const chatService = new ChatService(prisma, toolProvider, costTrackingService);
const encoder = new TextEncoder();

const stream = new ReadableStream({
  async start(controller) {
    await chatService.processMessage(
      { personaId, agentInstanceId, conversationId, userId, message },
      {
        onTextChunk: (text) => controller.enqueue(encoder.encode(JSON.stringify({ type: "text", content: text }) + "\n")),
        onToolCall: (name, input) => controller.enqueue(encoder.encode(JSON.stringify({ type: "tool_call", name, input }) + "\n")),
        onToolResult: (name, result) => controller.enqueue(encoder.encode(JSON.stringify({ type: "tool_result", name, result }) + "\n")),
        onDone: (result) => {
          controller.enqueue(encoder.encode(JSON.stringify({ type: "done", ...result }) + "\n"));
          controller.close();
        },
      }
    );
  },
});
```

**Step 4: Run ALL existing tests to verify no regressions**

```bash
pnpm vitest run
```

**Step 5: Commit**

```bash
git commit -m "refactor: extract ChatService from chat route with callback API"
```

---

## Task 7: Slack Events API Webhook Handler

**Files:**
- Create: `src/app/api/webhooks/slack/events/route.ts`
- Create: `src/app/api/webhooks/slack/events/route.test.ts`
- Create: `src/server/services/slack-event-handler.ts`
- Create: `src/server/services/slack-event-handler.test.ts`

**DoD:** Events API endpoint handles url_verification, verifies signatures per-app, routes messages to ChatService, streams responses back to Slack. 100% coverage.

**Step 1: Write failing tests for signature verification**

```typescript
describe("POST /api/webhooks/slack/events", () => {
  it("returns challenge for url_verification", ...);
  it("rejects requests with stale timestamp (>300s)", ...);
  it("rejects requests with invalid signature", ...);
  it("filters bot self-messages (returns 200, no processing)", ...);
  it("deduplicates retries via x-slack-retry-num", ...);
  it("returns 200 and processes message in background", ...);
});
```

**Step 2: Write failing tests for SlackEventHandler**

```typescript
describe("SlackEventHandler", () => {
  it("resolves Slack user from cache (SlackUserMapping)", ...);
  it("resolves Slack user via users.info on cache miss and caches result", ...);
  it("posts ephemeral rejection for unknown Helm user", ...);
  it("posts ephemeral message when users.info fails", ...);
  it("finds existing conversation from SlackThreadMapping", ...);
  it("creates new conversation + mapping for new channel message", ...);
  it("creates new conversation + mapping for DM", ...);
  it("calls ChatService.processMessage with correct persona context", ...);
  it("posts first text chunk as new message in thread", ...);
  it("updates message with subsequent chunks (debounced)", ...);
  it("adds wrench reaction on tool call, removes on result", ...);
  it("posts final message with checkmark on done", ...);
});
```

**Step 3: Implement route**

```typescript
import { after } from "next/server";

export async function POST(req: Request) {
  const body = await req.text();
  const timestamp = req.headers.get("x-slack-request-timestamp") ?? "";
  const signature = req.headers.get("x-slack-signature") ?? "";
  const retryNum = req.headers.get("x-slack-retry-num");

  // 1. Timestamp staleness check
  if (Math.abs(Date.now() / 1000 - parseInt(timestamp, 10)) > 300) {
    return new Response("Stale timestamp", { status: 401 });
  }

  const payload = JSON.parse(body);

  // 2. Handle url_verification (no signature check needed per Slack docs)
  if (payload.type === "url_verification") {
    return Response.json({ challenge: payload.challenge });
  }

  // 3. Lookup SlackApp for signing secret
  const slackApp = await prisma.slackApp.findFirst({ where: { slackAppId: payload.api_app_id } });
  if (!slackApp) return new Response("Unknown app", { status: 401 });

  // 4. Verify signature with per-app secret
  const signingSecret = decrypt(slackApp.signingSecret);
  if (!verifySignature(signingSecret, timestamp, body, signature)) {
    return new Response("Invalid signature", { status: 401 });
  }

  // 5. Filter bot self-messages
  if (payload.event?.user === slackApp.botUserId || payload.event?.bot_id) {
    return new Response("OK", { status: 200 });
  }

  // 6. Deduplicate retries
  if (retryNum) return new Response("OK", { status: 200 });

  // 7. ACK — then process async
  after(async () => {
    const handler = new SlackEventHandler(prisma, chatService, slackApp);
    await handler.handleMessage(payload);
  });

  return new Response("OK", { status: 200 });
}
```

**Step 4: Implement SlackEventHandler**

```typescript
export class SlackEventHandler {
  constructor(
    private prisma: PrismaClient,
    private chatService: ChatService,
    private slackApp: SlackApp & { persona: Persona }
  ) {}

  async handleMessage(payload: SlackEventPayload): Promise<void> {
    // Resolve user → SlackUserMapping cache → users.info fallback
    // Resolve conversation → SlackThreadMapping lookup or create
    // Call chatService.processMessage with Slack callbacks:
    //   onTextChunk → postMessage (first) / update (subsequent, debounced 500ms)
    //   onToolCall → reactions.add wrench
    //   onToolResult → reactions.remove wrench
    //   onDone → final update + reactions.add white_check_mark
  }
}
```

**Step 5: Run tests, verify pass**

**Step 6: Commit**

```bash
git commit -m "feat: add Slack Events API handler with bidirectional chat"
```

---

## Task 8: NotificationService Integration — Campaign Thread Mapping

**Files:**
- Modify: `src/server/services/notification-service.ts`
- Modify: `src/server/services/__tests__/notification-service.test.ts` (if exists, else create)

**DoD:** When `initializeThread()` creates a campaign thread, it also creates a `SlackThreadMapping` record. Uses `SlackApp.botToken` as primary credential source.

**Step 1: Write failing tests**

```typescript
describe("NotificationService with SlackApp", () => {
  it("uses SlackApp.botToken when available", ...);
  it("creates SlackThreadMapping when initializing thread", ...);
  it("falls back to legacy credential resolution when no SlackApp", ...);
});
```

**Step 2: Modify `initializeThread()`**

After storing `slackThreadTs` on AgentInstance, also create `SlackThreadMapping`:

```typescript
// After storing thread_ts:
const slackApp = await this.prisma.slackApp.findUnique({
  where: { personaId: agent.personaId },
});
if (slackApp && slackApp.channelId && agent.slackThreadTs) {
  // Find or create a ChatConversation for this campaign thread
  const conversation = await this.prisma.chatConversation.create({
    data: {
      personaId: agent.personaId,
      agentInstanceId: agent.id,
      userId: agent.persona.ownerUserId,
      title: `${agent.workflowTemplate.name} — ${agent.persona.name}`,
    },
  });
  await this.prisma.slackThreadMapping.create({
    data: {
      slackAppId: slackApp.id,
      threadTs: agent.slackThreadTs,
      channelId: slackApp.channelId,
      conversationId: conversation.id,
      agentInstanceId: agent.id,
    },
  });
}
```

**Step 3: Update credential resolution**

Add `SlackApp.botToken` as highest priority source in `initSlack()`:

```typescript
private async initSlack(agent: AgentWithPersona): Promise<void> {
  // Priority 1: SlackApp bot token
  const slackApp = await this.prisma.slackApp.findUnique({
    where: { personaId: agent.personaId },
  });
  if (slackApp?.status === "ACTIVE" && slackApp.botToken) {
    const decrypted = this.credentialStore.decrypt(slackApp.botToken);
    this.slack.getClient(decrypted);
    return;
  }
  // Priority 2: CredentialStore (existing)
  // Priority 3: Legacy persona.slackBotToken (existing)
}
```

**Step 4: Run tests, verify pass**

**Step 5: Commit**

```bash
git commit -m "feat: create SlackThreadMapping on campaign thread init"
```

---

## Task 9: Persona Deletion Cleanup

**Files:**
- Modify: `src/app/api/personas/[id]/route.ts`
- Modify or create: `src/app/api/personas/[id]/__tests__/route.test.ts`

**DoD:** Deleting a persona cleans up the Slack app (manifest delete + channel archive). 100% coverage.

**Step 1: Write failing tests**

```typescript
describe("DELETE /api/personas/[id]", () => {
  it("deletes Slack app via manifest API when SlackApp exists", ...);
  it("archives Slack channel when SlackApp has channelId", ...);
  it("proceeds with persona deletion even if Slack cleanup fails", ...);
  it("works normally when no SlackApp exists", ...);
});
```

**Step 2: Add cleanup before persona deletion**

```typescript
// Before prisma.persona.delete:
const slackApp = await prisma.slackApp.findUnique({ where: { personaId: id } });
if (slackApp) {
  try {
    if (slackApp.status === "ACTIVE") {
      // Archive channel
      if (slackApp.botToken && slackApp.channelId) {
        const client = new WebClient(decrypt(slackApp.botToken));
        await client.conversations.archive({ channel: slackApp.channelId });
      }
      // Delete Slack app via manifest
      await slackManifestService.deleteApp(slackApp.slackAppId);
    }
  } catch (error) {
    console.error("Slack cleanup failed, proceeding with deletion:", error);
  }
}
// Cascade delete handles SlackApp + SlackThreadMapping rows
```

**Step 3: Run tests, verify pass**

**Step 4: Commit**

```bash
git commit -m "feat: clean up Slack app and channel on persona deletion"
```

---

## Task 10: Update Existing Chat Route for personaId

**Files:**
- Modify: `src/app/api/agents/[id]/chat/route.ts`
- Run existing tests to verify no regression

**DoD:** Existing chat route passes `personaId` when creating conversations. All existing tests pass.

**Step 1: Update conversation creation to include personaId**

In the POST handler, where `ChatConversation` is created, add `personaId` from the loaded agent:

```typescript
const conversation = await prisma.chatConversation.create({
  data: {
    agentInstanceId: agentId,
    personaId: agent.personaId,  // NEW
    userId: session.user.id,
    title: parsed.data.message.slice(0, 100),
  },
});
```

**Step 2: Run all tests**

```bash
pnpm vitest run
```

**Step 3: Commit**

```bash
git commit -m "fix: pass personaId when creating chat conversations"
```

---

## Task Summary

| # | Task | Dependencies | Key Files |
|---|---|---|---|
| 1 | Prisma schema changes | None | `prisma/schema.prisma` |
| 2 | Zod validation schemas | None | `src/lib/validation.ts` |
| 3 | Workspace config route | 1, 2 | `src/app/api/workspace/slack-config/route.ts` |
| 4 | SlackManifestService | 1 | `src/server/services/slack-manifest.ts` |
| 5 | Persona Slack app route + OAuth | 1, 2, 4 | `src/app/api/personas/[id]/slack-app/route.ts` |
| 6 | ChatService extraction | 1 | `src/server/services/chat-service.ts` |
| 7 | Events API handler | 1, 2, 6 | `src/app/api/webhooks/slack/events/route.ts` |
| 8 | NotificationService integration | 1 | `src/server/services/notification-service.ts` |
| 9 | Persona deletion cleanup | 4 | `src/app/api/personas/[id]/route.ts` |
| 10 | Chat route personaId update | 1 | `src/app/api/agents/[id]/chat/route.ts` |

**Parallel execution opportunities:**
- Tasks 1 + 2 can run in parallel (no shared files)
- Tasks 3 + 4 can run in parallel (both depend on 1 only)
- Tasks 8 + 9 + 10 can run in parallel (independent modifications)
- Task 6 is the highest-risk refactor — should get a dedicated review checkpoint before Task 7
