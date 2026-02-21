# Cost Tracking Dashboard — Design Document

> **Tier 2 deliverable** | Spec reference: Section 9.2.4
> **Date:** 2026-02-21
> **Status:** Approved

## Overview

Add team-level cost visibility with per-agent, per-workflow-run, and per-user aggregation. Daily/weekly/monthly burn rates, configurable budget thresholds, alert rules, and historical trend analysis. Builds on the existing `CostTrackingService` (per-agent `costSpent` tracking, auto-pause at 100%).

## Scope

**In scope:**
- Claude API token cost tracking (per-execution event granularity)
- New `CostEvent` table for time-series history
- Configurable per-agent warning/pause thresholds
- Cost dashboard page with burn rate charts and tables
- Role-based views (Admin sees team + all agents, Owner sees own agents, Viewer sees team summary)
- Slack warning notification at configurable threshold
- SSE real-time cost alert events

**Out of scope:**
- MCP tool call cost tracking
- Infrastructure cost tracking (Fargate compute, S3 storage)
- Email alert delivery
- Budget forecasting / projections
- Cost allocation by workflow stage (data is captured but UI drilldown deferred)

## Data Model

### New: `CostEvent` model

```prisma
model CostEvent {
  id                 String   @id @default(cuid())
  agentInstanceId    String   @map("agent_instance_id")
  userId             String   @map("user_id")
  workflowTemplateId String   @map("workflow_template_id")
  stageName          String?  @map("stage_name")
  inputTokens        Int      @map("input_tokens")
  outputTokens       Int      @map("output_tokens")
  cost               Decimal  @db.Decimal(10, 6)
  model              String   @default("claude-sonnet-4-20250514")
  timestamp          DateTime @default(now())

  agentInstance AgentInstance @relation(fields: [agentInstanceId], references: [id])
  user          User          @relation(fields: [userId], references: [id])

  @@index([agentInstanceId])
  @@index([userId])
  @@index([timestamp])
  @@index([workflowTemplateId])
  @@map("cost_events")
}
```

### Modified: `AgentInstance`

Add fields:
- `costWarningThreshold Decimal @default(75.0) @db.Decimal(5, 2)` — percentage at which warning notification fires
- `costPauseThreshold Decimal @default(100.0) @db.Decimal(5, 2)` — percentage at which auto-pause fires
- `costWarningNotifiedAt DateTime?` — tracks when the last warning was sent (prevents spam)

Keep existing `costBudget` and `costSpent` as denormalized running totals for fast reads.

### Modified: `User`

Add relation: `costEvents CostEvent[]`

## API Routes

| Route | Method | Description | Access |
|-------|--------|-------------|--------|
| `/api/costs` | GET | Aggregated cost data with filters | Owner (own agents), Admin (all) |
| `/api/costs/time-series` | GET | Time-series cost data for charts | Owner (own), Admin (all) |
| `/api/costs/agents/[id]` | GET | Cost breakdown for a single agent | Owner (own agent), Admin (any) |
| `/api/costs/team` | GET | Team-level rollups by user | Admin only |

### Query parameters (shared)

- `period`: `day` | `week` | `month` — aggregation bucket size
- `from` / `to`: ISO date strings — date range filter
- `agentId`: filter to specific agent
- `userId`: filter to specific user (admin only)
- `workflowTemplateId`: filter to specific workflow

### Response: `/api/costs/time-series`

```json
{
  "series": [
    { "date": "2026-02-20", "cost": 1.23, "tokens": 45000 },
    { "date": "2026-02-21", "cost": 0.87, "tokens": 31000 }
  ],
  "total": { "cost": 2.10, "tokens": 76000 }
}
```

### Response: `/api/costs/team`

```json
{
  "users": [
    { "userId": "...", "name": "Brett", "totalCost": 15.42, "agentCount": 3, "avgCostPerAgent": 5.14 }
  ],
  "teamTotal": { "cost": 45.20, "tokens": 1230000, "activeAgents": 12 }
}
```

### Modified: `PATCH /api/agents/[id]`

Accept additional fields: `costBudget`, `costWarningThreshold`, `costPauseThreshold`.

## Dashboard UI

### New page: `/dashboard/costs`

**Admin view:**
1. **Summary cards** (top row): Total spend (this period), Active agents count, Avg cost/agent, Budget utilization %
2. **Burn rate chart**: recharts `AreaChart` with daily/weekly/monthly period toggle
3. **Per-user table**: User name, total spend, agent count, avg cost/agent — sortable
4. **Per-agent table**: Agent name, persona, workflow, spent/budget, status badge (ok/warning/exceeded), threshold config button
5. **Alert log**: Recent budget warnings and auto-pauses

**Owner view:** Same layout minus per-user table (filtered to own agents).

**Viewer view:** Summary cards + burn rate chart (read-only, team totals only).

### Modified: Agent detail page

- Add threshold config inputs (warning %, pause %)
- Replace static progress bar with richer cost card showing daily burn rate

### New sidebar entry

"Costs" nav item with dollar-sign icon between "Approvals" and "Audit Log".

### Components

- `CostSummaryCards` — 4 stat cards
- `BurnRateChart` — recharts AreaChart with period toggle
- `CostTable` — reusable sortable table for per-user and per-agent views
- `ThresholdConfig` — inline form for warning/pause threshold percentages

### Library

- `recharts` for charting (lightweight, React-native, common in Next.js projects)

## Alerting

### Warning notification

When `checkBudget()` detects the warning threshold is crossed for the first time (no prior `costWarningNotifiedAt` or last notification was before threshold was re-crossed):
- Send Slack message to persona's channel: "Agent [name] has used [X]% of its $[budget] ($[spent] spent)"
- Set `costWarningNotifiedAt` to now

### Auto-pause notification (existing)

At `costPauseThreshold`, auto-pause fires (existing behavior). Threshold value now read from agent config instead of hardcoded 100%.

### SSE events

Emit `cost_alert` event via the existing EventEmitter when warning or auto-pause fires. Dashboard listens and updates in real-time.

## CostTrackingService Changes

### Modified methods

- `recordUsage(agentId, tokens, cost, metadata)` — additionally creates a `CostEvent` record with `userId`, `workflowTemplateId`, `stageName`, `inputTokens`, `outputTokens`, `model`
- `checkBudget(agentId)` — reads `costWarningThreshold` and `costPauseThreshold` from agent config instead of hardcoded values. Sends Slack warning on first threshold crossing.

### New methods

- `getTimeSeries(filters)` — queries `CostEvent` with `date_trunc()` for time-series aggregation
- `getAggregate(filters)` — returns totals for a filter set
- `getUserCosts(userId?, dateRange?)` — per-user cost rollup
- `getTeamCosts(dateRange?)` — team-level aggregation by user
