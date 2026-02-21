# Cost Tracking Dashboard — Design Document

> **Tier 2 deliverable** | Spec reference: Section 9.2.4
> **Date:** 2026-02-21
> **Status:** Approved (Iteration 2 — addresses Security + CTO review blockers)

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

  // No FK relation for workflowTemplateId — intentional. Stage-level cost
  // drilldown is deferred. Adding an FK would generate an unnecessary migration
  // when the drilldown UI is added later. The index is sufficient for filtering.

  @@index([agentInstanceId, timestamp])  // primary query: agent cost history
  @@index([userId, timestamp])           // primary query: user cost history
  @@index([timestamp])                   // admin: full-table time range scans
  @@index([workflowTemplateId])          // future: workflow cost drilldown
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

## Validation Schemas

Add to `src/lib/validation.ts`:

```typescript
// Query params shared across /api/costs/* routes
export const CostQuerySchema = z.object({
  period: z.enum(["day", "week", "month"]).default("day"),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  agentId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),       // admin only — enforced at route level
  workflowTemplateId: z.string().min(1).optional(),
});
export type CostQueryInput = z.infer<typeof CostQuerySchema>;

// Threshold update fields for PATCH /api/agents/[id]
export const UpdateAgentThresholdsSchema = z.object({
  costBudget: z.number().positive().optional(),
  costWarningThreshold: z.number().min(1).max(100).optional(),
  costPauseThreshold: z.number().min(1).max(200).optional(),
});
export type UpdateAgentThresholdsInput = z.infer<typeof UpdateAgentThresholdsSchema>;
```

## Security & Access Control

### Middleware protection

Update `src/middleware.ts` to add `/api/costs/:path*` to the protected route matchers, alongside existing `/api/integrations/*`, `/api/skills/*`, etc.

### Route-level auth

Every cost API route handler MUST call `requireAuth()` as its first action (defense-in-depth, even though middleware gates the path).

### RBAC enforcement per route

| Route | Admin | Owner | Viewer |
|-------|-------|-------|--------|
| `GET /api/costs` | All data; can pass any `userId` | Own agents only; `userId` param ignored/rejected | 403 Forbidden |
| `GET /api/costs/time-series` | All data; can pass any `userId` | Own agents only; `userId` param ignored/rejected | Team totals only (no `agentId`/`userId` filters) |
| `GET /api/costs/agents/[id]` | Any agent | Own agent only (verify via `agentInstance.persona.ownerUserId === session.user.id`) | 403 Forbidden |
| `GET /api/costs/team` | Full per-user rollups | 403 Forbidden | 403 Forbidden |

### Owner ownership filter (Prisma pattern)

For Owner-scoped CostEvent queries, use the join path:
```typescript
where: {
  agentInstance: { persona: { ownerUserId: session.user.id } }
}
```

### userId parameter enforcement

```typescript
// In every cost route handler:
if (params.userId && session.user.role !== "ADMIN") {
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}
```

### Multi-role helper

Add a `requireRoleOneOf(roles: UserRole[])` helper to `src/lib/auth.ts`:
```typescript
export async function requireRoleOneOf(roles: UserRole[]): Promise<Session> {
  const session = await requireAuth();
  if (!roles.includes(session.user.role as UserRole)) {
    throw new Error("Insufficient permissions");
  }
  return session;
}
```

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

### Response: `/api/costs`

```json
{
  "agents": [
    {
      "agentId": "...",
      "agentName": "Scout Campaign #3",
      "personaName": "Scout",
      "workflowName": "ABM BDR",
      "costBudget": 10.0,
      "costSpent": 4.52,
      "budgetUtilization": 45.2,
      "status": "ok",
      "costWarningThreshold": 75,
      "costPauseThreshold": 100
    }
  ],
  "summary": {
    "totalCost": 45.20,
    "totalTokens": 1230000,
    "activeAgents": 12,
    "avgCostPerAgent": 3.77
  }
}
```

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

### New types

```typescript
/** Required metadata for every cost recording — NOT optional. */
interface CostEventMetadata {
  userId: string;
  workflowTemplateId: string;
  stageName?: string;
  inputTokens: number;
  outputTokens: number;
  model?: string;  // defaults to "claude-sonnet-4-20250514"
}

interface TimeSeriesBucket {
  date: string;       // ISO date string (day/week/month bucket)
  cost: number;
  tokens: number;
}

interface TimeSeriesResult {
  series: TimeSeriesBucket[];
  total: { cost: number; tokens: number };
}
```

### Modified methods

**`recordUsage(agentId: string, cost: number, metadata: CostEventMetadata)`**

Breaking signature change — `metadata` is **required** (not optional) to prevent incomplete CostEvent rows. All existing tests must be updated to supply metadata. The method:
1. Atomically increments `costSpent` on AgentInstance via `prisma.agentInstance.update` with `increment`
2. Creates a `CostEvent` record with all metadata fields
3. Calls `checkBudget()` passing the post-increment agent data (single DB round-trip via Prisma `update` with `select`)

**`checkBudget(agent: { costSpent, costBudget, costWarningThreshold, costPauseThreshold, costWarningNotifiedAt })`**

Changed from `checkBudget(agentId)` to accept agent data directly — eliminates redundant DB fetch. The `recordUsage` method passes the post-update agent fields. Behavior:
- Returns `"ok"` when `(spent / budget) * 100 < warningThreshold`
- Returns `"warning"` when `>= warningThreshold` AND `< pauseThreshold`. On first crossing (no `costWarningNotifiedAt` or `costWarningNotifiedAt` is before the last time agent was in "ok" state), sends Slack warning and sets `costWarningNotifiedAt`. After notification is sent, still returns `"warning"` (callers should check status, not notification state).
- Returns `"exceeded"` when `>= pauseThreshold`. Triggers auto-pause.
- **Reset logic:** `costWarningNotifiedAt` is cleared (set to null) whenever agent transitions back to `"ok"` status (i.e., budget is increased). This avoids complex re-crossing detection.

### New methods

**`getTimeSeries(filters: CostQueryInput, ownerUserId?: string): Promise<TimeSeriesResult>`**

Uses Prisma `groupBy` with application-level date bucketing (NOT raw SQL `date_trunc()`). This keeps queries mockable with standard `vi.fn()` patterns and avoids `$queryRaw`:

```typescript
// Prisma groupBy returns per-day data; application code aggregates to week/month
const events = await prisma.costEvent.groupBy({
  by: ["timestamp"],
  where: buildWhereClause(filters, ownerUserId),
  _sum: { cost: true, inputTokens: true, outputTokens: true },
  orderBy: { timestamp: "asc" },
});
// Application-level bucketing: group results by day/week/month
```

The `ownerUserId` param is passed for Owner-scoped queries (uses the `agentInstance.persona.ownerUserId` join).

**`getAggregate(filters: CostQueryInput, ownerUserId?: string)`** — returns totals for a filter set using `prisma.costEvent.aggregate`.

**`getUserCosts(dateRange?)`** — per-user cost rollup using `groupBy` on `userId`. Admin only.

**`getTeamCosts(dateRange?)`** — team-level aggregation by user. Admin only.

### TDD notes

Existing test fixtures (`makeAgent()` in `cost-tracking.test.ts`) must be extended with:
- `costWarningThreshold: new Decimal(75)`
- `costPauseThreshold: new Decimal(100)`
- `costWarningNotifiedAt: null`

New RED test cases for `checkBudget`:
- Agent at 74% with warningThreshold=75 → returns "ok"
- Agent at 75% with warningThreshold=75 → returns "warning", sends Slack
- Agent at 76% with warningThreshold=75, already notified → returns "warning", does NOT re-send Slack
- Agent at 100% with pauseThreshold=100 → returns "exceeded", triggers auto-pause
- Agent at 50% with custom warningThreshold=50 → returns "warning"
- Budget increased (back to "ok") then re-crossed → sends warning again (costWarningNotifiedAt was cleared)

### SSE event shape

```typescript
interface CostAlertEvent {
  type: "cost_alert";
  payload: {
    agentId: string;
    agentName: string;
    alertLevel: "warning" | "exceeded";
    budgetUtilization: number;  // percentage
    costSpent: number;
    costBudget: number;
  };
}
```

Emitted on the `"costs"` SSE channel (dedicated channel, not `"all"` fanout).

## Dependencies

- Add `recharts` to `package.json` — required for `BurnRateChart` component

## Changes from Design Review Gate (Iteration 2)

Addressed 9 blocking issues from Security + CTO reviewers:

**Security fixes:**
- Added middleware protection for `/api/costs/*` routes
- Specified RBAC enforcement per route with explicit Prisma filter patterns
- Added `userId` parameter enforcement (admin-only, 403 for non-admins)
- Added IDOR protection via ownership verification on `/api/costs/agents/[id]`
- Added `requireRoleOneOf()` multi-role helper

**CTO fixes:**
- Defined `CostEventMetadata` interface — `metadata` is required on `recordUsage`
- Specified `checkBudget` accepts agent data directly (no redundant DB fetch) with concrete threshold behavior and reset logic
- Changed `getTimeSeries` from `date_trunc()` to Prisma `groupBy` + application-level bucketing (mockable in tests)
- Added `CostQuerySchema` and `UpdateAgentThresholdsSchema` Zod schemas
- Specified Owner RBAC filter chain (`agentInstance.persona.ownerUserId`)
- Added TDD test case specifications for configurable thresholds

**Architect non-blocking items incorporated:**
- Composite indexes on CostEvent (`[agentInstanceId, timestamp]`, `[userId, timestamp]`)
- Documented intentional lack of FK on `workflowTemplateId`
- Specified single DB round-trip pattern for `recordUsage` → `checkBudget`
