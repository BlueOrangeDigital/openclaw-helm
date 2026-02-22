# Per-Persona Slack Apps — Design Document

**Date**: 2026-02-22
**Status**: Approved (Iteration 2 — post design review gate)

## Problem

Users can only interact with agents via the web Chat interface. They want to communicate with each agent/persona directly in Slack — with the persona appearing as a real Slack bot (own name, avatar, identity). Each workflow (campaign) should live in its own thread within the persona's channel.

## Architecture Overview

Each persona gets its own Slack app created programmatically via the Slack App Manifest API. A thin Events API handler translates Slack messages into calls to the existing chat system, and streams responses back as Slack messages.

```
User creates Persona → Manifest API creates Slack App → OAuth install (one click)
    → Auto-create #agent-{name} channel → Bot is live

User messages in Slack thread → Events API → ChatService → Claude agentic loop
    → Response streamed back via chat.postMessage + chat.update
```

Key principle: The existing chat API logic (system prompt building, agentic loop, tool execution, cost tracking) is extracted into a shared `ChatService` that both the HTTP route and the Slack Events handler call.

## Data Model

### New: `SlackApp` (one per persona)

| Field | Type | Description |
|---|---|---|
| id | cuid | Primary key |
| personaId | FK → Persona (unique) | 1:1 with persona |
| slackAppId | String | From Slack API response |
| clientId | String (encrypted) | OAuth client ID |
| clientSecret | String (encrypted) | OAuth client secret |
| signingSecret | String (encrypted) | For webhook verification |
| botToken | String (encrypted) | Obtained after OAuth install |
| botUserId | String | Bot's Slack user ID (for self-message filtering) |
| channelId | String | Auto-created channel ID |
| channelName | String | e.g., "agent-jason" |
| status | Enum | PENDING_INSTALL, ACTIVE, FAILED, DELETED |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### New: `SlackThreadMapping` (maps threads to conversations)

| Field | Type | Description |
|---|---|---|
| id | cuid | Primary key |
| slackAppId | FK → SlackApp | Which persona's app |
| threadTs | String | Slack thread timestamp |
| channelId | String | Channel where thread lives |
| conversationId | FK → ChatConversation | Linked chat conversation |
| agentInstanceId | FK → AgentInstance (nullable) | Null for general persona chat |
| Unique | (slackAppId, threadTs, channelId) | |
| Index | conversationId | For reverse lookups (find Slack thread for a conversation) |

### New: `SlackUserMapping` (caches Slack user → Helm user resolution)

| Field | Type | Description |
|---|---|---|
| id | cuid | Primary key |
| slackUserId | String | Slack user ID (e.g., U_JOSH) |
| slackWorkspaceId | String | Slack team ID |
| userId | FK → User | Resolved Helm user |
| slackEmail | String | Email used for resolution (audit trail) |
| resolvedAt | DateTime | When the mapping was established |
| Unique | (slackUserId, slackWorkspaceId) | One mapping per Slack user per workspace |

### New: `SlackWorkspaceConfig` (one per workspace)

| Field | Type | Description |
|---|---|---|
| id | cuid | Primary key |
| userId | FK → User (onDelete: SetNull, nullable) | Admin who set it up — SetNull on user deletion to prevent orphaning |
| workspaceId | String (unique) | Slack team ID — unique constraint prevents duplicate workspace configs |
| workspaceName | String | |
| configToken | String (encrypted) | Manifest API access token |
| refreshToken | String (encrypted) | For auto-rotation |
| tokenExpiresAt | DateTime | |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### Existing model changes

- `ChatConversation.agentInstanceId` — **make nullable**, add `personaId String? @map("persona_id")` FK. General persona chat (no campaign) creates conversations with `agentInstanceId: null, personaId: persona.id`. Campaign-scoped chat continues to set `agentInstanceId`. The web chat route is updated to pass `personaId` as well.
- `Persona.slackChannelId` — auto-populated from `SlackApp.channelId`
- `AgentInstance.slackThreadTs` — campaign notification threads
- `Persona.slackBotToken` — deprecated, new apps use `SlackApp.botToken`

## Persona Creation → Slack App Flow

1. User creates persona (existing flow)
2. User clicks "Connect to Slack" → `POST /api/personas/{id}/slack-app`
3. `SlackManifestService` loads workspace config token (auto-rotates if near expiry)
4. Builds manifest JSON with persona name, avatar, scopes, webhook URLs
5. Calls `apps.manifest.create` → stores `SlackApp` record (PENDING_INSTALL)
6. Generates cryptographic OAuth `state` parameter: `crypto.randomBytes(16).toString('hex')`, stores in DB tied to `SlackApp.id` + user session with 10-minute TTL
7. Returns OAuth install URL to frontend (includes `state` parameter)
8. User redirected to Slack OAuth → clicks "Allow"
9. OAuth callback verifies `state` parameter matches stored value (CSRF prevention) → rejects with 403 if mismatch or expired
10. Exchanges code for bot token via `oauth.v2.access`
11. Updates `SlackApp` with bot token, bot user ID, status → ACTIVE
12. Creates `#agent-{name}` channel, bot joins, posts welcome message
13. Updates `Persona.slackChannelId` with new channel ID
14. Redirects user back to Helm UI

Channel naming: `agent-{persona.name.toLowerCase().replace(/\s+/g, '-')}` with collision handling (append `-2`, `-3`, up to `-10`, then error).

### Manifest Bot Scopes

Explicitly enumerated scopes for each persona app:

| Scope | Purpose |
|---|---|
| `chat:write` | Post messages as the persona bot |
| `chat:write.customize` | Override display name/icon per message (fallback for non-bot-user contexts) |
| `channels:manage` | Auto-create `#agent-{name}` channel |
| `channels:history` | Read messages in channels the bot is in (Events API) |
| `channels:read` | List channels for collision checking |
| `groups:history` | Read messages in private channels |
| `groups:read` | List private channels |
| `im:history` | Read DMs to the bot |
| `im:read` | Read DM metadata |
| `im:write` | Open DM conversations |
| `reactions:write` | Add/remove reactions (tool call indicators) |
| `reactions:read` | Read reactions |
| `users:read` | Get user info |
| `users:read.email` | Get user email for Helm account resolution (**required** — without this, enterprise workspaces mask emails) |
| `chat:write.public` | Post to channels without joining first |

Error recovery: Abandoned OAuth leaves `SlackApp` in PENDING_INSTALL. "Connect to Slack" button reappears with same OAuth URL.

## Bidirectional Chat via Events API

### Inbound (Slack → Helm)

New endpoint: `POST /api/webhooks/slack/events`

**Synchronous phase (before 200 response):**

1. Verify request timestamp staleness: reject with 401 if `abs(now - X-Slack-Request-Timestamp) > 300` seconds (prevents replay attacks)
2. Lookup `SlackApp` by `api_app_id` from request body → get `signingSecret`
3. Verify HMAC-SHA256 signature using per-app signing secret with `crypto.timingSafeEqual` → reject with 401 if invalid
4. Handle `url_verification` challenge → return challenge value immediately
5. Filter bot self-messages (check `event.user === SlackApp.botUserId`) → return 200 and stop
6. Deduplicate retries via `x-slack-retry-num` header → return 200 if already processing
7. Return 200 (ACK within 3 seconds)

**Async phase (background processing via `after()`):**

Uses Next.js `after()` API (available since Next.js 15) to schedule background work that survives after the response is sent. This is the correct mechanism for Vercel/serverless deployments — unlike fire-and-forget Promises, `after()` callbacks are guaranteed to run to completion. For self-hosted deployments, `after()` works identically in Node.js mode.

Fallback: If `after()` is unavailable (older Next.js), use a self-invoked internal API route (`POST /api/internal/slack-event-process`) with a shared secret header for authentication.

8. Resolve Slack user → Helm user:
   a. Check `SlackUserMapping` cache table first (by `slackUserId` + `slackWorkspaceId`)
   b. On cache miss: call `users.info` (requires `users:read.email` scope — explicitly included in manifest) to get email
   c. Lookup Helm `User` by email
   d. If found: create `SlackUserMapping` cache record for future messages
   e. If NOT found: post ephemeral message via `chat.postEphemeral`: "You don't have a Helm account linked to {email}. Sign up at helm.com to chat with {personaName}." → **stop processing** (no ChatService call, no cost tracking, no conversation created)
   f. If `users.info` fails (rate limit, scope denied): post ephemeral message: "Unable to verify your identity. Please try again." → **stop processing**
9. Resolve conversation:
   - Thread reply → lookup `SlackThreadMapping` → existing `ChatConversation`
   - New channel message → create `ChatConversation` (with `personaId`, `agentInstanceId: null`) + `SlackThreadMapping`
   - DM → same as new channel message
10. Determine `agentInstanceId` from thread mapping (null for general chat)
11. Call `ChatService.processMessage()`

### Outbound (Helm → Slack)

Response streaming via callbacks:

| Callback | Slack action |
|---|---|
| First text chunk | `chat.postMessage` in thread → store `message_ts` |
| Subsequent text chunks | `chat.update` to append (debounced every ~500ms) |
| Tool call started | React with `wrench` on response message |
| Tool result received | Remove `wrench` reaction |
| Tool error | Post error detail as thread reply |
| Done | Final `chat.update` with complete text, react with `white_check_mark` |

### ChatService extraction

The existing `POST /api/agents/[id]/chat/route.ts` has the agentic loop inlined. Extract into `ChatService` with callback-based output:

```typescript
chatService.processMessage({
  agentInstanceId,    // nullable — null for general persona chat
  personaId,          // always set — identifies which persona
  conversationId,     // nullable — null if new conversation
  userId,
  message,
  onTextChunk: (text) => { ... },
  onToolCall: (name, input) => { ... },
  onToolResult: (name, result) => { ... },
  onDone: (result: { conversationId, tokensUsed }) => { ... },
})
```

The HTTP route wraps callbacks as NDJSON stream. The Slack handler wraps them as Slack API calls.

## Thread-per-Workflow Organization

```
#agent-jason
├─ [pinned] "Jason is online. Each campaign gets its own thread."
├─ Thread: "ABM BDR Campaign — Fintech Q1"
│  ├─ Campaign updates (stage completions, approvals)
│  └─ User ↔ Jason agentic chat (same thread)
├─ Thread: "ABM BDR Campaign — Healthcare Enterprise"
│  └─ ...
└─ General messages → auto-threaded for general persona chat
```

| Trigger | Action |
|---|---|
| Campaign starts (RUNNING) | `NotificationService.initializeThread()` posts parent message + creates `SlackThreadMapping` |
| User replies in campaign thread | Lookup mapping → chat with campaign context |
| User posts in channel (not in thread) | New general thread, `agentInstanceId: null` |
| User DMs persona bot | New conversation, general persona context |

## Workspace Setup & Token Rotation

### One-time admin setup

Admin visits Settings → Slack Workspace, pastes config token + refresh token from Slack's app config page.

`POST /api/workspace/slack-config` — **requires `ADMIN` role** (enforced via `requireRole("ADMIN")`). Validates tokens via `auth.test`, extracts workspace ID/name, stores encrypted tokens with 12h expiry. Returns 403 for non-admin users.

### Auto-rotation

`SlackManifestService.getConfigToken()` checks expiry before every Manifest API call. If token expires within 30 minutes, calls `tooling.tokens.rotate` with refresh token, updates stored tokens.

If rotation fails (refresh token revoked), marks config as expired and surfaces admin banner in Helm UI.

## Security

| Concern | Mitigation |
|---|---|
| Replay attacks | Reject requests where `abs(now - X-Slack-Request-Timestamp) > 300s` — checked synchronously before any processing |
| Per-app webhook verification | Lookup `SlackApp` by `api_app_id`, verify HMAC-SHA256 with that app's `signingSecret` — **synchronous, before 200 ACK** |
| OAuth CSRF | Cryptographic `state` parameter (`crypto.randomBytes(16).toString('hex')`) stored server-side with 10-min TTL, verified on callback. Reject with 403 on mismatch or expiry |
| Credential storage | All secrets (clientSecret, signingSecret, botToken, configToken, refreshToken) encrypted via AES-256-GCM in existing `CredentialStore` |
| User authorization | Slack user → Helm user via cached `SlackUserMapping` table (first resolution via `users.info` with `users:read.email` scope). No account = ephemeral rejection, no processing. Ownership checks enforced by `ChatService` |
| Workspace config privilege | `POST /api/workspace/slack-config` requires `ADMIN` role. Config token is the most privileged credential — encrypted, auto-rotated, admin-only |
| 3-second ACK requirement | Signature verification + bot filtering happen synchronously (sub-ms). 200 returned after auth. Async processing via Next.js `after()` |
| Bot infinite loops | Filter `event.user === SlackApp.botUserId` synchronously before ACK |
| User resolution DoS | `SlackUserMapping` cache table prevents per-message `users.info` API calls. Only first message from a new Slack user triggers the lookup |

## Scope

### In scope (v1)

- `SlackManifestService` — create/update/delete Slack apps
- `SlackWorkspaceConfig` admin setup page + token auto-rotation
- Per-persona OAuth install flow + bot token acquisition
- Auto channel creation (`#agent-{name}`)
- Events API handler (new endpoint)
- `ChatService` extraction from route handler
- Slack response streaming (post + update with debounce)
- `SlackThreadMapping` — thread ↔ conversation persistence
- Campaign thread auto-creation on start
- Per-app signature verification
- Slack user → Helm user email resolution
- Persona deletion cleanup (`apps.manifest.delete` + archive channel)

### Out of scope (future)

- Multi-workspace support
- Slack App Home tab
- Rich Block Kit responses (v1 posts text)
- File/image sharing from Slack
- Emoji reactions as commands
- Existing webhook handler migration (stays as-is for backward compat)

## Definition of Done

1. Admin can connect Slack workspace (config tokens stored, rotation works)
2. Creating a persona with "Connect to Slack" creates a Slack app named after the persona
3. One-click OAuth installs the app and creates `#agent-{name}` channel
4. Starting a campaign posts a thread in the persona's channel
5. User messages in thread → full agentic response (tools, workflow stages, cost tracking)
6. Responses stream back with typing indicator + chunked updates
7. Conversation history persists across Slack and web (shared `ChatConversation`)
8. Persona deletion cleans up the Slack app
9. All secrets encrypted, all webhooks signature-verified, bot self-messages filtered
