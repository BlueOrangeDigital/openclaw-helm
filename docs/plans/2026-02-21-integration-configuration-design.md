# Integration Configuration — Design

## Summary

Add credential management for integrations so users can configure API keys through the dashboard, with encrypted persistence and real-time health checks. Google integrations reuse the existing NextAuth OAuth tokens.

## Data Model

New `IntegrationCredential` table:

| Field | Type | Notes |
|-------|------|-------|
| id | String (cuid) | PK |
| userId | String | FK → User |
| integration | String | e.g. "slack", "apollo", "hubspot" |
| encryptedCreds | String | AES-256-GCM encrypted JSON |
| status | Enum (NOT_CONFIGURED, CONNECTED, FAILED) | Updated by health checks |
| lastCheckedAt | DateTime? | Last health check timestamp |
| createdAt | DateTime | |
| updatedAt | DateTime | |

Unique constraint: `[userId, integration]`.

Google Workspace and Google Analytics skip this table — they read tokens from the NextAuth `Account` table.

## API Routes

### `GET /api/integrations`

Returns all integrations with status for the current user. API-key integrations read from `IntegrationCredential`. Google integrations check the `Account` table for tokens.

Response: `{ name, status, hasCredentials, lastCheckedAt }[]`

### `PUT /api/integrations/[name]/credentials`

Saves or updates credentials. Encrypts and stores in `IntegrationCredential`. Runs immediate health check. Returns updated status.

### `POST /api/integrations/[name]/health`

Triggers a health check. Pulls credentials from DB (or Account table for Google). Calls `adapter.healthCheck()`. Updates status and `lastCheckedAt`.

## UI Behavior

Integrations page shows cards with three states:
- **Not Configured** (gray) — no credentials, shows "Configure" button
- **Connected** (green) — health check passed
- **Failed** (red) — credentials saved but health check failed

Clicking a card expands it inline with credential fields:

| Integration | Fields |
|-------------|--------|
| Slack | Bot Token |
| Apollo | API Key |
| HubSpot | Access Token |
| Asana | Access Token |
| Claude Code | Service API Key, Base URL (optional) |
| Web Research | API Key (optional) |
| Google Workspace | "Connected via Google sign-in" (auto) |
| Google Analytics | "Connected via Google sign-in" (auto) |

Credential values are write-only — never sent back to the client after saving.

## Google OAuth Scope Expansion

Add scopes to the Google provider in `auth.ts`:
- `https://www.googleapis.com/auth/drive`
- `https://www.googleapis.com/auth/documents`
- `https://www.googleapis.com/auth/spreadsheets`
- `https://www.googleapis.com/auth/analytics.readonly`

Set `access_type: "offline"` and `prompt: "consent"` to get refresh tokens. Existing users re-authenticate once to grant new scopes.

## Adapter Changes

- Rename `google-workspace` adapter to `google` (matches workflow tool names)
- Update `CredentialStore` to read/write from database instead of in-memory Map
- Wire `ToolProvider.handleToolCall()` to pull credentials from DB before calling adapters
- Replace hardcoded `/api/integrations/health` with the new `GET /api/integrations` endpoint

## Credential Fields Per Integration

| Integration | Credential Key | Required |
|-------------|---------------|----------|
| slack | botToken | yes |
| apollo | apiKey | yes |
| hubspot | accessToken | yes |
| asana | accessToken | yes |
| claude-code | serviceApiKey | yes |
| claude-code | baseUrl | no |
| web-research | apiKey | no |
| google | (from Account table) | auto |
| google-analytics | (from Account table) | auto |

## Out of Scope

- Real MCP client connections (future phase)
- External vault integration (AWS Secrets Manager, etc.)
- OAuth flows for HubSpot/Asana (API keys/PATs for MVP)
- Per-integration detail pages
- Rate limiting on adapter calls
