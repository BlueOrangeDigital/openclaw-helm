# Per-Persona Slack Apps — Design Document

**Date**: 2026-02-22
**Status**: Approved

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

### New: `SlackWorkspaceConfig` (one per workspace)

| Field | Type | Description |
|---|---|---|
| id | cuid | Primary key |
| userId | FK → User | Admin who set it up |
| workspaceId | String | Slack team ID |
| workspaceName | String | |
| configToken | String (encrypted) | Manifest API access token |
| refreshToken | String (encrypted) | For auto-rotation |
| tokenExpiresAt | DateTime | |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### Existing fields preserved

- `Persona.slackChannelId` — auto-populated from `SlackApp.channelId`
- `AgentInstance.slackThreadTs` — campaign notification threads
- `Persona.slackBotToken` — deprecated, new apps use `SlackApp.botToken`

## Persona Creation → Slack App Flow

1. User creates persona (existing flow)
2. User clicks "Connect to Slack" → `POST /api/personas/{id}/slack-app`
3. `SlackManifestService` loads workspace config token (auto-rotates if near expiry)
4. Builds manifest JSON with persona name, avatar, scopes, webhook URLs
5. Calls `apps.manifest.create` → stores `SlackApp` record (PENDING_INSTALL)
6. Returns OAuth install URL to frontend
7. User redirected to Slack OAuth → clicks "Allow"
8. OAuth callback exchanges code for bot token via `oauth.v2.access`
9. Updates `SlackApp` with bot token, bot user ID, status → ACTIVE
10. Creates `#agent-{name}` channel, bot joins, posts welcome message
11. Updates `Persona.slackChannelId` with new channel ID
12. Redirects user back to Helm UI

Channel naming: `agent-{persona.name.toLowerCase().replace(/\s+/g, '-')}` with collision handling (append `-2`, `-3`).

Error recovery: Abandoned OAuth leaves `SlackApp` in PENDING_INSTALL. "Connect to Slack" button reappears with same OAuth URL.

## Bidirectional Chat via Events API

### Inbound (Slack → Helm)

New endpoint: `POST /api/webhooks/slack/events`

1. Handle `url_verification` challenge (Slack setup handshake)
2. ACK with 200 immediately (Slack requires response within 3 seconds)
3. Process asynchronously:
   a. Verify signature using per-app signing secret (lookup `SlackApp` by `api_app_id`)
   b. Filter bot self-messages (check `event.user === SlackApp.botUserId`)
   c. Deduplicate retries via `x-slack-retry-num` header
   d. Map Slack user → Helm user (email lookup via `users.info`)
   e. Resolve conversation:
      - Thread reply → lookup `SlackThreadMapping` → existing `ChatConversation`
      - New channel message → create `ChatConversation` + `SlackThreadMapping`
      - DM → same as new channel message
   f. Determine `agentInstanceId` from thread mapping (null for general chat)
   g. Call `ChatService.processMessage()`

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
  agentInstanceId,
  conversationId,
  userId,
  message,
  onTextChunk: (text) => { ... },
  onToolCall: (name, input) => { ... },
  onToolResult: (name, result) => { ... },
  onDone: (tokensUsed) => { ... },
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

`POST /api/workspace/slack-config` validates via `auth.test`, extracts workspace ID/name, stores encrypted tokens with 12h expiry.

### Auto-rotation

`SlackManifestService.getConfigToken()` checks expiry before every Manifest API call. If token expires within 30 minutes, calls `tooling.tokens.rotate` with refresh token, updates stored tokens.

If rotation fails (refresh token revoked), marks config as expired and surfaces admin banner in Helm UI.

## Security

| Concern | Mitigation |
|---|---|
| Per-app webhook verification | Lookup `SlackApp` by `api_app_id`, verify HMAC-SHA256 with that app's `signingSecret` |
| Credential storage | All secrets (clientSecret, signingSecret, botToken, configToken, refreshToken) encrypted via AES-256-GCM in existing `CredentialStore` |
| User authorization | Slack user → Helm user via email lookup. No account = ephemeral rejection message. Ownership checks enforced by `ChatService`. |
| 3-second ACK requirement | Events handler returns 200 immediately, processes async. Deduplicates retries via `x-slack-retry-num`. |
| Bot infinite loops | Filter `event.user === SlackApp.botUserId` before processing |
| Config token privilege | Most privileged credential — encrypted, auto-rotated, admin-only access |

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
