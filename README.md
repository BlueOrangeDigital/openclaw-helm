# Helm

AI Agent Orchestration Platform for automating multi-stage business workflows with human-in-the-loop approval gates.

Helm lets you define **personas** (AI agent identities), compose **skills** into **workflows** (ordered sequences of stages), and launch **agent instances** that execute those workflows autonomously — pausing for human approval when configured, tracking costs, and reporting results via Slack.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Database Schema](#database-schema)
- [Core Concepts](#core-concepts)
- [Agent Execution Pipeline](#agent-execution-pipeline)
- [Agent Chat Interface](#agent-chat-interface)
- [User Profile and Onboarding](#user-profile-and-onboarding)
- [Integrations](#integrations)
- [Campaign Asset Pipeline](#campaign-asset-pipeline)
- [Google Drive Auto-Sync](#google-drive-auto-sync)
- [Cost Tracking Dashboard](#cost-tracking-dashboard)
- [Approval Flow with Escalation](#approval-flow-with-escalation)
- [Slack Per-Persona Apps](#slack-per-persona-apps)
- [API Reference](#api-reference)
- [Dashboard](#dashboard)
- [Testing](#testing)
- [Deployment](#deployment)

---

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────┐
│                      Next.js App (16)                         │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐  │
│  │  Dashboard UI │  │  API Routes  │  │  Auth (NextAuth)   │  │
│  │  (React 19)   │  │  (REST)      │  │  Google SSO        │  │
│  └──────┬───────┘  └──────┬───────┘  └────────────────────┘  │
│         │                 │                                   │
│  ┌──────┴─────────────────┴───────────────────────────────┐  │
│  │                  Service Layer                          │  │
│  │  AgentExecutor · WorkflowEngine · ApprovalService       │  │
│  │  CostTracking · Notifications · CrashRecovery          │  │
│  │  ChatService · SlackManifestService · SlackEventHandler │  │
│  │  DriveSyncService · UserProfileService                  │  │
│  └──────────────────────┬─────────────────────────────────┘  │
│                         │                                     │
│  ┌──────────────────────┴─────────────────────────────────┐  │
│  │              Claude Runtime (Anthropic SDK)              │  │
│  │  Tool calls ──► ToolProvider ──► MCP Registry           │  │
│  │  Built-in web search (web_search_20250305)              │  │
│  └──────────────────────┬─────────────────────────────────┘  │
│                         │                                     │
│  ┌──────────────────────┴─────────────────────────────────┐  │
│  │                Integration Adapters (11)                │  │
│  │  Slack · Apollo · HubSpot · Asana · Google · GA        │  │
│  │  Luma · Zest · Sanity · Claude · Web Research          │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                              │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐  │
│  │  PostgreSQL   │  │    Redis     │  │  BullMQ            │  │
│  │  (Prisma)     │  │  (ioredis)   │  │  (Polling)         │  │
│  └──────────────┘  └──────────────┘  └────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
                              ▲
                              │ Events API (webhooks)
                              │ OAuth callbacks
                              ▼
                    ┌──────────────────┐
                    │  Slack Workspace  │
                    │  Per-persona apps │
                    │  #channel threads │
                    └──────────────────┘
```

---

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Frontend | Next.js 16, React 19, Tailwind CSS 4 | Full-stack framework and UI |
| Backend | Next.js API Routes, TypeScript 5.9 | REST API endpoints |
| Database | PostgreSQL 16, Prisma 6 | Persistence and ORM |
| Queue | BullMQ, Redis 7 | Background job scheduling |
| Auth | NextAuth 5 (beta), Google OAuth | Authentication and RBAC |
| AI | Anthropic SDK 0.78 (Claude Sonnet 4) | LLM orchestration with tool use |
| Integrations | Slack, Apollo, HubSpot, Asana, Google, GA, Luma, Zest, Sanity | External tool adapters |
| Validation | Zod 4 | Runtime schema validation |
| Testing | Vitest 4 | Unit and integration tests |
| Infrastructure | Docker, AWS CDK | Containerization and IaC |

---

## Project Structure

```
src/
├── app/
│   ├── api/                          # REST API routes
│   │   ├── agents/                   # Agent CRUD and state management
│   │   │   └── [id]/chat/            # Agentic chat (NDJSON streaming)
│   │   ├── workflows/                # Workflow template management
│   │   ├── skills/                   # Skill marketplace CRUD
│   │   ├── personas/                 # Persona management
│   │   │   └── [id]/slack-app/       # Per-persona Slack app creation + status
│   │   ├── approvals/                # Approval request handling
│   │   ├── integrations/             # Credential storage and health checks
│   │   │   └── slack/oauth/callback/ # Slack OAuth callback (bot token exchange)
│   │   ├── costs/                    # Cost tracking API (summary, time-series, team)
│   │   ├── drive-sync/              # Google Drive auto-sync management
│   │   ├── profile/                  # User profile and onboarding
│   │   ├── workspace/slack-config/   # Admin workspace config (config token storage)
│   │   ├── tools/                    # Available tool listing
│   │   ├── audit/                    # Audit log retrieval
│   │   ├── events/                   # Event stream (webhook-compatible)
│   │   ├── webhooks/slack/           # Slack interaction handler
│   │   │   └── events/              # Slack Events API (bidirectional chat)
│   │   └── auth/[...nextauth]/       # NextAuth handlers
│   └── dashboard/                    # UI pages
│       ├── agents/                   # Agent list, create, detail/control, chat
│       ├── workflows/                # Workflow list, create, edit
│       ├── skills/                   # Skill marketplace, create, edit
│       ├── personas/                 # Persona list, create, detail (Drive sync, Slack)
│       ├── approvals/                # Approval queue
│       ├── costs/                    # Cost tracking dashboard
│       ├── integrations/             # Integration credential management
│       ├── settings/                 # User profile settings
│       └── audit/                    # Audit log viewer
├── server/
│   ├── agents/                       # Claude execution engine
│   │   ├── claude-runtime.ts         # Anthropic API orchestration loop
│   │   ├── tool-provider.ts          # Tool resolution and dispatch
│   │   ├── chat-prompt-builder.ts    # Chat system prompt with user profile injection
│   │   └── stage-prompt-builder.ts   # Stage prompt with workflow context injection
│   ├── integrations/                 # Adapter implementations
│   │   ├── base-adapter.ts           # Abstract adapter interface
│   │   ├── mcp-registry.ts           # Adapter registry
│   │   ├── credential-store.ts       # AES-256-GCM credential encryption
│   │   ├── registry-setup.ts         # Bootstrap all 11 adapters
│   │   ├── fetch-with-retry.ts       # Exponential backoff on HTTP 429
│   │   ├── slack/                    # Slack (postMessage, threads, interactive)
│   │   ├── apollo/                   # Apollo (search, enrich, sequences)
│   │   ├── hubspot/                  # HubSpot (contacts, companies, deals)
│   │   ├── asana/                    # Asana (tasks, projects)
│   │   ├── google/                   # Google Workspace (Drive, Docs, Sheets, OAuth)
│   │   ├── google-analytics/         # Google Analytics data
│   │   ├── luma/                     # Luma (event creation and management)
│   │   ├── zest/                     # Zest (one-pager generation and PDF retrieval)
│   │   ├── sanity/                   # Sanity CMS (pages, blog posts, events, publish)
│   │   ├── claude-code/              # Claude API health validation
│   │   └── web-research/             # Built-in web search (Anthropic server tool)
│   ├── services/                     # Business logic
│   │   ├── agent-executor.ts         # Stage execution orchestrator
│   │   ├── agent-lifecycle.ts        # State machine with valid transitions
│   │   ├── workflow-engine.ts        # Stage evaluation and transitions
│   │   ├── workflow-definition-resolver.ts  # Skill-to-stage compilation
│   │   ├── approval.ts              # Approval gates with escalation
│   │   ├── chat-service.ts          # Callback-based agentic chat (HTTP + Slack)
│   │   ├── cost-tracking.ts         # Budget enforcement with Slack alerts
│   │   ├── drive-sync.ts            # Google Drive folder sync to knowledge base
│   │   ├── user-profile.ts          # User profile CRUD with audit logging
│   │   ├── writing-style.ts         # AI-powered writing style extraction
│   │   ├── polling-engine.ts        # BullMQ recurring job scheduler
│   │   ├── notification-service.ts  # Slack notifications (Block Kit)
│   │   ├── slack-manifest.ts        # Slack Manifest API (app lifecycle)
│   │   ├── slack-event-handler.ts   # Slack Events API message processing
│   │   ├── crash-recovery.ts        # Stalled agent detection and recovery
│   │   ├── audit-log.ts             # Complete action audit trail
│   │   ├── knowledge-base.ts        # Persona knowledge management
│   │   ├── event-emitter.ts         # Agent event broadcasting
│   │   └── persona.ts               # Persona CRUD
│   └── db/
│       └── client.ts                 # Prisma singleton
├── components/                       # React UI components
├── lib/
│   ├── auth.ts                       # NextAuth config (Google SSO, RBAC)
│   └── validation.ts                 # Zod schemas for all entities
├── types/
│   └── workflow.ts                   # StageDefinition, TouchpointManifest, AssetPlan
└── hooks/                            # Custom React hooks

prisma/
├── schema.prisma                     # Database models and enums
├── migrations/                       # Database version control
├── seed.ts                           # Seed data (8 ABM/BDR skills)
└── skill-prompts.ts                  # Rich prompt templates for seeded skills

infra/                                # AWS CDK infrastructure (optional)
```

---

## Getting Started

### Prerequisites

- Node.js 22+
- pnpm 10+
- Docker and Docker Compose (for PostgreSQL and Redis)

### 1. Clone and install

```bash
git clone https://github.com/BlueOrangeDigital/helm.git
cd helm
pnpm install
```

### 2. Start infrastructure

```bash
docker compose up -d
```

This starts PostgreSQL 16 on port 5432 and Redis 7 on port 6379.

### 3. Configure environment

Pull the secrets from AWS using the following script:
```bash
./scripts/aws-secrets.sh pull --profile bod-internal --region us-east-2
```

This assumes your bod-internal profile is setup to the AWS account id 2289-4063-6803

Or setup manually

```bash
cp .env.example .env
```

Edit `.env` and fill in required values:

```env
DATABASE_URL="postgresql://helm:helm_dev@localhost:5432/helm_dev"
REDIS_URL="redis://localhost:6379"
NEXTAUTH_SECRET=""          # Generate: openssl rand -hex 32
NEXTAUTH_URL="http://localhost:3000"
CREDENTIAL_ENCRYPTION_KEY="" # Generate: openssl rand -hex 32
```

See [Environment Variables](#environment-variables) for all options.

### 4. Set up the database

```bash
pnpm db:generate    # Generate Prisma client
pnpm db:push        # Sync schema to database
pnpm db:seed        # Load default skills
```

### 5. Start the dev server

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Environment Variables

### Required

| Variable | Description |
|----------|-------------|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `NEXTAUTH_SECRET` | JWT signing key (32-char hex) |
| `NEXTAUTH_URL` | App base URL for auth callbacks |
| `CREDENTIAL_ENCRYPTION_KEY` | AES-256 key for encrypting integration credentials (32-byte hex) |

### Authentication (Google SSO)

| Variable | Description |
|----------|-------------|
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |

Authentication is restricted to `@blueorange.digital` email addresses. Google OAuth scopes include Drive, Docs, Sheets, and Analytics for deep Google Workspace integration.

### AI / Claude

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_API_KEY` | Anthropic API key for Claude. Used by the agent runtime and as a fallback for the Claude integration. |

### Slack Integration

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_APP_URL` | Public URL where Slack can reach your app (required for Events API webhooks and OAuth callbacks). For local dev, use a tunnel like ngrok. |

### Optional

| Variable | Description |
|----------|-------------|
| `HELM_API_URL` | Production API base URL (default: `https://helm.blueorange.dev`) |
| `DRIVE_SYNC_CRON_SECRET` | Bearer token for authenticating the Drive sync cron endpoint |

---

## Database Schema

The database uses PostgreSQL with Prisma ORM. Key models:

### Core Models

| Model | Purpose |
|-------|---------|
| `User` | Authenticated users with roles (ADMIN, OWNER, VIEWER) |
| `UserProfile` | Business identity, communication style, writing samples, and onboarding state |
| `Persona` | AI agent identities with personality configs and Slack channels |
| `Skill` | Reusable capabilities (prompt templates + tool references) |
| `WorkflowTemplate` | Ordered sequences of skills forming multi-stage workflows |
| `WorkflowSkill` | Join table linking skills to workflows with position and rejection routing |
| `AgentInstance` | Running agent with state machine, budget, cost thresholds, and polling config |

### Chat and Conversation Models

| Model | Purpose |
|-------|---------|
| `ChatConversation` | Tracks chat conversations across web and Slack. Links to persona and optionally to an agent instance |
| `ChatMessage` | Individual messages with role (user/assistant), content, tool calls, and token usage |
| `SlackThreadMapping` | Maps Slack thread timestamps to ChatConversation records for cross-platform continuity |
| `SlackUserMapping` | Caches Slack user ID to Helm user ID mappings to avoid per-message `users.info` API calls |

### Slack Integration Models

| Model | Purpose |
|-------|---------|
| `SlackApp` | Per-persona Slack app credentials (1:1 with Persona). Stores encrypted botToken, clientId, clientSecret, signingSecret, channelId, and OAuth state |
| `SlackWorkspaceConfig` | Workspace-level config token for Manifest API operations (one per workspace, ADMIN-managed) |

### Cost and Tracking Models

| Model | Purpose |
|-------|---------|
| `CostEvent` | Per-stage token usage and cost records with agent, user, and workflow references |
| `ApprovalRequest` | Human-in-the-loop gates (BINARY, SELECTION, COLLABORATIVE) with escalation tracking |
| `AuditLog` | Complete action trail (USER, AGENT, SYSTEM actors) |

### Knowledge and Sync Models

| Model | Purpose |
|-------|---------|
| `KnowledgeDocument` | Persona knowledge base with approval workflow and source tracking |
| `DriveSyncConfig` | Google Drive folder sync configuration per persona (folder ID, interval, lock state) |
| `IntegrationCredential` | AES-256-GCM encrypted credentials per user per integration |
| `SharedState` | Cross-agent state sharing with TTL |

### Agent State Machine

```
CREATED ──► RUNNING ──► COMPLETED
                │
                ├──► BLOCKED (awaiting approval) ──► RUNNING
                ├──► PAUSED (manual or budget) ──► RUNNING
                ├──► FAILED
                └──► ARCHIVED
```

---

## Core Concepts

### Personas

A persona is an AI agent identity. It has a name, personality configuration, and a default workflow. A user can own multiple personas. Each persona can optionally have:
- A dedicated **Slack app** (with matching name and avatar) for bidirectional chat — see [Slack Per-Persona Apps](#slack-per-persona-apps)
- **Google Drive sync** to automatically import documents into the persona's knowledge base — see [Google Drive Auto-Sync](#google-drive-auto-sync)

### Skills

Skills are the building blocks of workflows. Each skill defines:
- **Tools**: References to integration adapter methods (e.g., `apollo.searchPeople`, `sanity.createPage`)
- **Prompt template**: The system prompt sent to Claude when executing this skill as a workflow stage
- **Category**: RESEARCH, OUTREACH, CONTENT, CRM, ANALYTICS, MONITORING, or OTHER
- **Approval config**: Optional gate requiring human approval before proceeding
- **Monitoring config**: Optional recurring check configuration

The platform ships with 8 pre-built ABM/BDR skills:

| Skill | Category | Description |
|-------|----------|-------------|
| `campaign_strategy` | RESEARCH | Generate campaign strategy with audience segments, channel mix, and touchpoint manifest |
| `icp_research` | RESEARCH | Score and rank prospects using weighted ICP criteria |
| `asset_planning` | CONTENT | Read touchpoint manifest and generate structured asset plan (emails, one-pagers, landing pages, blog posts, webinars, social posts) |
| `asset_deployment` | CONTENT | Create assets in external systems (Luma events, Sanity CMS pages, Zest one-pagers) |
| `hubspot_load` | CRM | Load ICP contacts into HubSpot with deduplication and custom property mapping |
| `sequence_copy` | OUTREACH | Generate personalized 5-touch outreach sequences with per-contact personalization |
| `campaign_launch` | OUTREACH | Run pre-launch checklist, verify tracking, activate campaign |
| `monitoring` | MONITORING | Track campaign metrics across GA4 and HubSpot, calculate CPL/ROI |

### Workflows

Workflows are ordered sequences of skills that define a multi-stage execution plan. When a workflow is assigned to an agent, the `WorkflowDefinitionResolver` compiles the skills into `StageDefinition` objects at launch time (snapshot-on-launch pattern). Each stage includes:
- System prompt from the skill (with workflow name/description injected)
- Tool definitions resolved from the skill's tool references
- Approval gate configuration
- Rejection routing (which stage to go to if an approval is rejected)

### Agent Instances

An agent instance is a running execution of a workflow by a persona. It tracks:
- Current stage and stage context
- Cost budget and spending (with configurable warning and pause thresholds)
- Polling interval for background execution
- State machine transitions with audit logging

---

## Agent Execution Pipeline

The execution pipeline is the core of Helm. Here's how an agent processes a workflow stage:

### 1. Polling Engine (BullMQ)

The `PollingEngine` schedules recurring wake-up jobs for each running agent based on its `pollingIntervalMin`. When a job fires, it invokes the `AgentExecutor`. The polling engine also handles approval escalation scheduling.

### 2. Agent Executor

The `AgentExecutor` loads the agent instance, checks if the current stage has a pending approval gate, and if clear, calls the `WorkflowEngine` to evaluate and execute the stage. When a stage requires approval, the executor creates an `ApprovalRequest`, notifies the user via Slack, and schedules re-ask reminders.

### 3. Workflow Engine

The `WorkflowEngine` determines which stage to execute, checks approval requirements, and delegates to the `ClaudeRuntime` for LLM execution. After execution, it handles stage transitions (advance to next stage, route to rejection target, or complete the workflow).

### 4. Claude Runtime

The `ClaudeRuntime` is the LLM execution loop:

1. Builds the tool array from adapter tool definitions
2. If the stage uses `web-research.*` tools, injects Anthropic's built-in `web_search_20250305` server tool
3. Sends the system prompt and user prompt to Claude Sonnet 4 via the Anthropic SDK
4. Enters an iterative tool-use loop (up to 10 iterations):
   - If Claude returns `tool_use` blocks, dispatches them to the appropriate adapter via the `ToolProvider`
   - Feeds tool results back to Claude
   - If Claude returns `server_tool_use` blocks (web search), these are handled automatically by the Anthropic API
   - Continues until Claude produces a final text response or iterations are exhausted
5. Returns the output text, token usage, and tool call log

### 5. Tool Provider

The `ToolProvider` resolves tool names (e.g., `slack.postMessage`) to:
- Claude-compatible tool definitions (name, description, input schema)
- The correct adapter and method for execution
- Decrypted credentials from the `CredentialStore`

### 6. Cost Tracking

After each stage execution, the `CostTrackingService` records a `CostEvent` with token usage and estimated cost. If spending exceeds the warning threshold (default 75%), it sends a Slack alert. At the pause threshold (default 100%), it auto-pauses the agent. Both thresholds are configurable per agent.

---

## Agent Chat Interface

Each agent instance has a built-in chat interface accessible from the dashboard. The `ChatService` provides a unified agentic chat loop shared between the web UI and Slack.

### How It Works

1. User sends a message via the web chat UI or Slack
2. The `ChatService` builds a system prompt that includes:
   - The persona's personality configuration
   - The user's profile (title, company, writing style)
   - Active campaign context and available workflow stages
   - Connected integration tools
3. Claude processes the message in an iterative tool-use loop (up to 10 iterations)
4. Responses stream back as NDJSON (web) or Slack message updates

### Workflow Stage Execution from Chat

When an agent has an active workflow, the chat exposes a `start_workflow_stage` tool. Users can trigger workflow stage execution directly from conversation. When triggered from chat, approval gates are auto-resolved (the user's message serves as implicit approval).

### Cross-Platform Continuity

Conversations started in Slack appear in the web chat and vice versa. `SlackThreadMapping` records link Slack thread timestamps to `ChatConversation` IDs for seamless cross-platform continuity.

---

## User Profile and Onboarding

New users go through a 3-step onboarding wizard:

1. **Identity** — Title, company, industry
2. **Communication Style** — Tone, formality level, preferred sign-off
3. **Writing Samples** — Paste 1-5 writing samples for AI-powered style extraction

The `WritingStyleService` analyzes writing samples using Claude and generates a structured style summary. This profile is injected into all chat and workflow stage prompts so agents match the user's voice and context.

Profile settings are editable at `/dashboard/settings/profile`.

---

## Integrations

Helm uses an adapter pattern for integrations. Each adapter extends `BaseAdapter` and implements:

```typescript
abstract class BaseAdapter {
  abstract readonly name: string;
  abstract healthCheck(credentials: Record<string, string>): Promise<boolean>;
  abstract callTool(method: string, params: Record<string, unknown>): Promise<unknown>;
  abstract getAvailableTools(): ToolDefinition[];
}
```

### Available Integrations

| Integration | Adapter | Tools | Credentials |
|-------------|---------|-------|-------------|
| **Slack** | `SlackAdapter` | `postMessage`, `postThread`, `postInteractiveMessage` | Bot Token |
| **Apollo** | `ApolloAdapter` | `searchPeople`, `enrichCompany`, `createContact`, `manageSequence` | API Key |
| **HubSpot** | `HubSpotAdapter` | CRM operations (contacts, companies, deals) | Access Token |
| **Asana** | `AsanaAdapter` | `createTask`, `updateTask`, `addComment`, `getProject` | Access Token |
| **Google Workspace** | `GoogleAdapter` | Drive, Docs, Sheets operations | Google SSO (OAuth) |
| **Google Analytics** | `GoogleAnalyticsAdapter` | Analytics data retrieval | Google SSO (OAuth) |
| **Luma** | `LumaAdapter` | `createEvent`, `getEvent` | API Key |
| **Zest** | `ZestAdapter` | `createRequest`, `getRequestStatus`, `approveAndGetPdf` | Base URL + API Key |
| **Sanity CMS** | `SanityAdapter` | `createPage`, `createBlogPost`, `createInsightArticle`, `createEvent`, `publish`, `getDocument` | Project ID + Dataset + API Token |
| **Claude (Anthropic)** | `ClaudeCodeAdapter` | Health validation | API Key (env fallback) |
| **Web Research** | `WebResearchAdapter` | `search` (built-in) | None (Anthropic server tool) |

### Retry and Rate Limiting

All campaign asset adapters (Luma, Zest, Sanity) use `fetchWithRetry` for resilient API calls. This utility retries on HTTP 429 (rate limit) responses with exponential backoff (1s initial delay, max 3 retries, doubling each attempt).

### Credential Security

Integration credentials are encrypted at rest using AES-256-GCM via the `CredentialStore`. The encryption key is derived from the `CREDENTIAL_ENCRYPTION_KEY` environment variable. Credentials are decrypted only at the moment of tool execution and are never logged or transmitted in plaintext.

### MCP Registry

All 11 adapters are registered in the `MCPRegistry` at startup. The registry provides:
- Adapter lookup by name
- Tool listing across all adapters
- Health check aggregation

---

## Campaign Asset Pipeline

The ABM workflow includes two content stages that leverage the Luma, Zest, and Sanity integrations:

### Asset Planning Stage

The `asset_planning` skill reads the `TouchpointManifest` (output of `campaign_strategy`) and ICP data (output of `icp_research`), then generates a structured `AssetPlan` as JSON. The asset plan contains typed asset entries:

| Asset Type | Fields |
|-----------|--------|
| `EmailAsset` | Subject lines, body, CTA per audience variant |
| `OnePagerAsset` | Zest prompt, talking points, target persona |
| `LandingPageAsset` | Slug, sections (hero, content, CTA, form, card grid, stats bar) |
| `BlogPostAsset` | Title, excerpt, body, categories |
| `WebinarAsset` | Title, description, date/time, timezone, speakers |
| `SocialPostAsset` | Platform, copy variants with optional CTAs |
| `InPersonAsset` | Venue, agenda, leave-behinds |

### Asset Deployment Stage

The `asset_deployment` skill creates assets in external systems following a specific order:

1. **Luma** — Create webinar/event entries, capture event IDs and registration URLs
2. **Sanity Events** — Create CMS event pages linked to Luma events via `lumaEventId`
3. **Sanity Pages/Posts** — Create landing pages, blog posts, and insight articles as drafts
4. **Zest** — Submit one-pager generation requests, poll for completion, retrieve signed PDF URLs
5. **Sanity Publish** — Publish all draft documents (with `_helmCampaignId` ownership verification)
6. **Report** — Store all URLs and asset references in `stageContext`

All Sanity documents are tagged with `_helmCampaignId` to enforce campaign ownership. The `publish` tool verifies this tag matches before publishing, preventing cross-campaign document manipulation.

---

## Google Drive Auto-Sync

Personas can sync documents from Google Drive folders into their knowledge base automatically.

### How It Works

1. Configure a Drive folder to sync from the persona detail page
2. Helm periodically checks the folder for new or updated files (configurable interval, default 6 hours)
3. Supported files are downloaded, converted to text, and stored as `KnowledgeDocument` records
4. Documents are created with `PENDING_REVIEW` status for human approval before use

### Supported File Types

| Source Format | Conversion |
|--------------|------------|
| Google Docs | Exported as plain text |
| Google Sheets | Exported as CSV |
| Google Slides | Exported as plain text |
| Markdown, TXT, CSV | Native import |

### Safety Controls

- **50 MB** file size limit per document
- **10 sync configs** maximum per persona (DoS protection)
- **Content hash deduplication** — unchanged files are skipped
- **30-minute lock timeout** — prevents concurrent syncs on the same config
- **Rate-limited manual triggers** — 1 per minute per config
- **Timing-safe cron authentication** — Bearer token comparison for the scheduled endpoint

### API Routes

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/drive-sync` | List sync configs for a persona |
| `POST` | `/api/drive-sync` | Create new sync config |
| `PUT` | `/api/drive-sync/[id]` | Update sync config (enable/disable, change interval) |
| `DELETE` | `/api/drive-sync/[id]` | Delete sync config |
| `POST` | `/api/drive-sync/[id]/trigger` | Manually trigger sync |
| `GET` | `/api/drive-sync/[id]/status` | Get sync status and document counts |
| `POST` | `/api/drive-sync/cron` | Scheduled sync endpoint (requires `DRIVE_SYNC_CRON_SECRET`) |

---

## Cost Tracking Dashboard

Helm tracks token usage and estimated cost for every agent interaction. The cost dashboard at `/dashboard/costs` provides visibility into spending.

### Features

- **Summary cards** — Total cost, active agents, average cost per agent, total tokens
- **Burn rate chart** — Time-series visualization of daily/hourly spend
- **Agent cost table** — Per-agent costs with workflow, state, and budget utilization
- **Alert log** — Cost warning history
- **Role-based views** — ADMINs see organization-wide data + team breakdown; OWNERs see their own agents

### Budget Enforcement

Each agent instance has configurable cost controls:

| Field | Default | Description |
|-------|---------|-------------|
| `costBudget` | $10.00 | Maximum spend before auto-pause |
| `costWarningThreshold` | 75% | Budget utilization percentage that triggers a Slack alert |
| `costPauseThreshold` | 100% | Budget utilization percentage that auto-pauses the agent |

Thresholds are configurable per agent via `PATCH /api/agents/[id]`.

### API Routes

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/costs` | Agent cost summary with budget utilization | OWNER+ |
| `GET` | `/api/costs/agents/[id]` | Cost events for a specific agent | OWNER+ |
| `GET` | `/api/costs/team` | Team costs aggregated by user | ADMIN |
| `GET` | `/api/costs/time-series` | Daily/hourly burn rate | OWNER+ |

---

## Approval Flow with Escalation

When an agent reaches a workflow stage with an approval gate, it blocks and notifies the user. The approval system supports three gate types:

| Type | Description |
|------|-------------|
| **BINARY** | Simple approve or reject |
| **SELECTION** | Choose from predefined options |
| **COLLABORATIVE** | Multi-person approval |

### Re-ask and Escalation

If the user doesn't respond to an approval request:

1. **Initial ask** — Slack notification sent, 15-minute timer starts
2. **Reminder 1** — Re-ask sent after 15 minutes (escalation count = 1)
3. **Reminder 2** — Re-ask sent after another 15 minutes (escalation count = 2)
4. **Escalation** — After 3 total asks, the approval is marked as `ESCALATED`, an admin is notified, and the system stops following up

Approvals can also be resolved implicitly via chat — when a user triggers `start_workflow_stage` from the chat interface, any pending approval for that stage is auto-resolved.

---

## Slack Per-Persona Apps

Helm creates a dedicated Slack bot app for each persona using Slack's [App Manifest API](https://api.slack.com/reference/manifests). Each persona's Slack app has the persona's name and avatar, its own channel, and supports bidirectional agentic chat — users message the bot in Slack and receive AI-generated responses powered by the same ChatService that handles web chat.

### Architecture

```
┌─────────────┐    Manifest API     ┌───────────────────┐
│  Helm Admin  │ ──────────────────► │  Slack Workspace   │
│  (one-time)  │  config token       │                    │
└─────────────┘                      │  ┌──────────────┐ │
                                     │  │ Persona App 1 │ │
┌─────────────┐    OAuth install     │  │ #jason-bdr    │ │
│  Helm App    │ ◄──────────────────►│  ├──────────────┤ │
│  (per-persona│    bot token        │  │ Persona App 2 │ │
│   setup)     │                     │  │ #sarah-cs     │ │
└──────┬──────┘                      │  └──────────────┘ │
       │                             └────────┬──────────┘
       │                                      │
       │  Events API (webhook)                │
       ◄──────────────────────────────────────┘
       │
       ▼
  ChatService (callback-based)
  ├── HTTP: NDJSON streaming (web chat)
  └── Slack: chat.postMessage + debounced chat.update
```

**Key components:**

| Service | Purpose |
|---------|---------|
| `SlackManifestService` | Creates/deletes Slack apps via Manifest API, manages config token rotation |
| `ChatService` | Callback-based agentic chat loop shared by web and Slack transports |
| `SlackEventHandler` | Processes incoming Slack messages, resolves users, dispatches to ChatService |
| `NotificationService` | Sends workflow notifications and approval requests using per-persona bot tokens |

### Setup

#### Prerequisites

- A Slack workspace on a **paid plan** (for unlimited third-party apps)
- `CREDENTIAL_ENCRYPTION_KEY` set in your environment (see [Environment Variables](#environment-variables))
- `NEXT_PUBLIC_APP_URL` set to a publicly reachable URL (Slack must reach your webhook endpoint)

For local development, use a tunnel:

```bash
# ngrok
ngrok http 3000
# Then set NEXT_PUBLIC_APP_URL=https://your-subdomain.ngrok-free.app
```

#### Step 1: Generate a Slack Configuration Token

Configuration tokens authorize Helm to create and manage Slack apps on your workspace via the Manifest API.

1. Go to **https://api.slack.com/apps** and sign in to your workspace
2. Navigate to **Your Organizations** in the left sidebar, or go directly to https://api.slack.com/authentication/config-tokens
3. Click **Generate Token** for your workspace
4. Copy the two values:
   - **Access Token** (`xoxe.xoxp-...`) — the config token
   - **Refresh Token** (`xoxe-1-...`) — used for auto-rotation (tokens expire every 12 hours)

#### Step 2: Save the Workspace Configuration

As an ADMIN user, save the tokens via the API. Helm encrypts them at rest and auto-rotates before expiry.

```bash
curl -X PUT https://<your-app-url>/api/workspace/slack-config \
  -H "Content-Type: application/json" \
  -H "Cookie: <your-session-cookie>" \
  -d '{
    "configToken": "xoxe.xoxp-1-YOUR-CONFIG-TOKEN",
    "refreshToken": "xoxe-1-YOUR-REFRESH-TOKEN"
  }'
```

Expected response:

```json
{
  "workspaceId": "T12345",
  "workspaceName": "Your Workspace",
  "status": "connected"
}
```

You can verify the configuration at any time:

```bash
curl https://<your-app-url>/api/workspace/slack-config \
  -H "Cookie: <your-session-cookie>"
```

#### Step 3: Create a Slack App for a Persona

Once the workspace is configured, create a dedicated Slack app for any persona:

```bash
curl -X POST https://<your-app-url>/api/personas/<PERSONA_ID>/slack-app \
  -H "Cookie: <your-session-cookie>"
```

This calls the Slack Manifest API to create a new app with the persona's name, required bot scopes, and your Events API webhook URL. It returns:

```json
{
  "slackApp": { "id": "...", "slackAppId": "A123...", "status": "PENDING_INSTALL" },
  "oauthUrl": "https://slack.com/oauth/v2/authorize?client_id=...&scope=...&state=..."
}
```

#### Step 4: Install the App (One Click)

Open the `oauthUrl` in a browser. This is the **only manual step per persona** — Slack requires user consent to install an app. After clicking "Allow", the OAuth callback automatically:

1. Exchanges the authorization code for a bot token
2. Creates a `#persona-name` channel (with collision handling if the name is taken)
3. Posts a welcome message in the channel
4. Stores the encrypted bot token and marks the app as `ACTIVE`

#### Step 5: Start Chatting

Once the app is active, any message sent in the persona's Slack channel triggers:

1. Slack sends an event to `POST /api/webhooks/slack/events`
2. The webhook verifies the HMAC-SHA256 signature and returns a 200 ACK within 3 seconds
3. Async processing (via Next.js `after()`) resolves the Slack user, finds or creates a conversation, and calls `ChatService`
4. The persona's AI response streams back as Slack messages (initial `chat.postMessage` followed by debounced `chat.update` calls)

Workflow campaign threads also appear in the persona's channel, creating a unified view of all agent activity.

### Thread Organization

Each workflow/campaign gets its own thread in the persona's Slack channel:

- **Campaign threads**: Created by `NotificationService.initializeThread()` when a campaign starts. Stage completions, daily digests, and alerts appear as threaded replies.
- **Direct chat threads**: Created when a user messages the bot. Each new top-level conversation maps to a `SlackThreadMapping` record for cross-platform continuity (messages sent via Slack appear in the web chat and vice versa).

### Security

- **HMAC-SHA256 signature verification** on every incoming webhook (per-app signing secrets)
- **Timestamp staleness rejection** (events older than 5 minutes are rejected)
- **AES-256-GCM encryption** for all stored credentials (bot tokens, client secrets, config tokens)
- **CSRF-safe OAuth state** with 10-minute TTL
- **Bot self-message filtering** to prevent infinite loops
- **ADMIN-only** workspace configuration endpoint

---

## API Reference

All API routes require authentication via NextAuth session. Role-based access control enforces permissions.

### Agents

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/agents` | List agents (filtered by role) | All |
| `POST` | `/api/agents` | Create agent instance | OWNER+ |
| `GET` | `/api/agents/[id]` | Agent details | All |
| `PUT` | `/api/agents/[id]` | Update agent state | OWNER+ |
| `PATCH` | `/api/agents/[id]` | Update cost thresholds | OWNER+ |
| `DELETE` | `/api/agents/[id]` | Delete agent | ADMIN |

### Agent Chat

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/agents/[id]/chat` | List conversations for agent | OWNER+ |
| `POST` | `/api/agents/[id]/chat` | Send message (NDJSON streaming response) | OWNER+ |
| `GET` | `/api/agents/[id]/chat/[conversationId]` | Get full conversation with messages | OWNER+ |

### Workflows

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/workflows` | List workflow templates | All |
| `POST` | `/api/workflows` | Create workflow | ADMIN |
| `GET` | `/api/workflows/[id]` | Workflow details | All |
| `PUT` | `/api/workflows/[id]` | Update workflow | ADMIN |

### Skills

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/skills` | List skills (marketplace) | All |
| `POST` | `/api/skills` | Create skill | ADMIN |
| `GET` | `/api/skills/[id]` | Skill details | All |
| `PUT` | `/api/skills/[id]` | Update skill | ADMIN |

### Personas

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/personas` | List personas | All |
| `POST` | `/api/personas` | Create persona | OWNER+ |
| `GET` | `/api/personas/[id]` | Persona details | All |
| `PUT` | `/api/personas/[id]` | Update persona | OWNER+ |
| `DELETE` | `/api/personas/[id]` | Delete persona (archives Slack channel, deletes Slack app) | OWNER+ |
| `POST` | `/api/personas/[id]/slack-app` | Create dedicated Slack app for persona | OWNER+ |
| `GET` | `/api/personas/[id]/slack-app` | Get Slack app status for persona | All |

### Approvals

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/approvals` | List pending approvals | All |
| `POST` | `/api/approvals` | Create approval request | System |
| `GET` | `/api/approvals/[id]` | Approval details | All |
| `PUT` | `/api/approvals/[id]` | Resolve (approve/reject) | Assigned approver |

### Integrations

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/integrations` | List all 11 integrations with status | All |
| `PUT` | `/api/integrations/[name]/credentials` | Store encrypted credentials | OWNER+ |
| `POST` | `/api/integrations/[name]/health` | Single integration health check | All |

### Costs

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/costs` | Agent cost summary with budget utilization | OWNER+ |
| `GET` | `/api/costs/agents/[id]` | Cost events for specific agent | OWNER+ |
| `GET` | `/api/costs/team` | Team costs aggregated by user | ADMIN |
| `GET` | `/api/costs/time-series` | Daily/hourly burn rate | OWNER+ |

### Drive Sync

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/drive-sync` | List sync configs | OWNER+ |
| `POST` | `/api/drive-sync` | Create sync config | OWNER+ |
| `PUT` | `/api/drive-sync/[id]` | Update sync config | OWNER+ |
| `DELETE` | `/api/drive-sync/[id]` | Delete sync config | OWNER+ |
| `POST` | `/api/drive-sync/[id]/trigger` | Manually trigger sync | OWNER+ |
| `GET` | `/api/drive-sync/[id]/status` | Get sync status | OWNER+ |
| `POST` | `/api/drive-sync/cron` | Scheduled sync (Bearer token auth) | System |

### User Profile

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `GET` | `/api/profile` | Get user profile | All |
| `PUT` | `/api/profile` | Create or update profile | All |
| `POST` | `/api/profile/complete-onboarding` | Mark onboarding complete | All |

### Workspace Configuration

| Method | Path | Description | Role |
|--------|------|-------------|------|
| `PUT` | `/api/workspace/slack-config` | Store encrypted Slack config token for Manifest API | ADMIN |
| `GET` | `/api/workspace/slack-config` | Check workspace Slack configuration status | ADMIN |

### Slack Integration

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/integrations/slack/oauth/callback` | OAuth callback for Slack app installation |
| `POST` | `/api/webhooks/slack/events` | Slack Events API webhook (bidirectional chat) |

### Other

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/tools` | List all available tools across adapters |
| `GET` | `/api/audit` | Audit log entries |
| `GET` | `/api/events` | Event stream |
| `POST` | `/api/webhooks/slack` | Slack interaction handler (legacy) |

---

## Dashboard

The dashboard provides a complete management UI for the platform:

| Page | Path | Description |
|------|------|-------------|
| Overview | `/dashboard` | Running agents, blocked count, pending approvals, active campaigns |
| Agents | `/dashboard/agents` | Agent list with state indicators |
| Create Agent | `/dashboard/agents/new` | Launch new agent with persona + workflow |
| Agent Detail | `/dashboard/agents/[id]` | Controls (start/pause/resume), stage progress, cost with configurable thresholds |
| Agent Chat | `/dashboard/agents/[id]/chat` | Agentic chat with streaming responses, tool call visibility, and workflow stage execution |
| Workflows | `/dashboard/workflows` | Workflow template list |
| Create Workflow | `/dashboard/workflows/new` | Drag-and-drop skill composition |
| Edit Workflow | `/dashboard/workflows/[id]/edit` | Modify workflow stages |
| Skills | `/dashboard/skills` | Skill marketplace with categories |
| Create Skill | `/dashboard/skills/new` | Define new skill with prompt + tools |
| Edit Skill | `/dashboard/skills/[id]/edit` | Modify skill configuration |
| Personas | `/dashboard/personas` | Persona list |
| Create Persona | `/dashboard/personas/new` | Define new AI persona |
| Persona Detail | `/dashboard/personas/[id]` | Edit persona, Drive sync config, Slack connection, agent instances |
| Approvals | `/dashboard/approvals` | Pending approval queue |
| Costs | `/dashboard/costs` | Cost tracking with burn rate chart, agent costs, team breakdown (ADMIN) |
| Integrations | `/dashboard/integrations` | Credential management for all 11 integrations with health status |
| Settings | `/dashboard/settings/profile` | User profile, communication style, writing sample capture |
| Audit Log | `/dashboard/audit` | Complete action history |

---

## Testing

The project uses Vitest for testing with strict coverage requirements.

```bash
# Run all tests
pnpm test

# Run tests in watch mode
pnpm test:watch

# Run with coverage report
pnpm test:coverage
```

Coverage thresholds are defined in `.coverage-thresholds.json` and enforced as a blocking gate.

---

## Deployment

### Docker

The project includes a multi-stage Dockerfile optimized for production:

```bash
# Build the production image
docker build -t helm .

# Run with docker-compose (production)
docker compose -f docker-compose.prod.yml up -d
```

The production compose file includes PostgreSQL and Redis with health checks.

### Environment

Production deployments require all [environment variables](#environment-variables) to be set. The app runs on port 3000 by default.

### Infrastructure

AWS CDK infrastructure code is available in the `infra/` directory for deploying to AWS.

---

## License

Private - Blue Orange Digital
