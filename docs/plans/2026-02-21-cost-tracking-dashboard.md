# Cost Tracking Dashboard — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add team-level cost visibility with per-agent/user aggregation, time-series charts, configurable budget thresholds, and Slack alerting — building on the existing `CostTrackingService`.

**Architecture:** New `CostEvent` Prisma model stores per-execution cost records. `CostTrackingService` gains new query methods using Prisma `groupBy` for time-series aggregation (no raw SQL). Four new API routes under `/api/costs/*` with role-based access. A new `/dashboard/costs` page uses `recharts` for burn rate charts. Configurable per-agent thresholds replace hardcoded 75%/100%.

**Tech Stack:** Prisma (schema + groupBy), Zod (query validation), recharts (charts), Next.js App Router (API routes + server components), SSE (real-time cost alerts)

**Design Doc:** `docs/plans/2026-02-21-cost-tracking-dashboard-design.md`

---

## Task 1: Schema Migration — CostEvent Model + AgentInstance Threshold Fields

**Files:**
- Modify: `prisma/schema.prisma`

**Step 1: Add CostEvent model and AgentInstance threshold fields to Prisma schema**

In `prisma/schema.prisma`, add after the `AgentInstance` model:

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

  // No FK for workflowTemplateId — intentional (stage drilldown deferred)
  @@index([agentInstanceId, timestamp])
  @@index([userId, timestamp])
  @@index([timestamp])
  @@index([workflowTemplateId])
  @@map("cost_events")
}
```

Add to `AgentInstance` model (after `costSpent` field):

```prisma
  costWarningThreshold Decimal    @default(75.0) @map("cost_warning_threshold") @db.Decimal(5, 2)
  costPauseThreshold   Decimal    @default(100.0) @map("cost_pause_threshold") @db.Decimal(5, 2)
  costWarningNotifiedAt DateTime? @map("cost_warning_notified_at")
```

Add to `AgentInstance` model relations:

```prisma
  costEvents         CostEvent[]
```

Add to `User` model relations:

```prisma
  costEvents             CostEvent[]
```

**Step 2: Generate Prisma client and push schema**

```bash
pnpm prisma generate
pnpm prisma db push
```

Expected: Schema pushed successfully, no errors.

**Step 3: Verify existing tests still pass**

```bash
pnpm vitest run
```

Expected: All existing tests PASS (the new fields have defaults so nothing breaks).

**Step 4: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat: add CostEvent model and configurable threshold fields to AgentInstance"
```

---

## Task 2: Validation Schemas — CostQuerySchema + UpdateAgentThresholdsSchema

**Files:**
- Modify: `src/lib/validation.ts`
- Create: `src/lib/validation-costs.test.ts`

**Step 1: Write failing tests for cost validation schemas**

`src/lib/validation-costs.test.ts`:
```typescript
import { describe, it, expect } from "vitest";
import { CostQuerySchema, UpdateAgentThresholdsSchema } from "./validation";

describe("CostQuerySchema", () => {
  it("validates with defaults (no params)", () => {
    const result = CostQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.period).toBe("day");
    }
  });

  it("accepts valid period values", () => {
    for (const period of ["day", "week", "month"] as const) {
      const result = CostQuerySchema.safeParse({ period });
      expect(result.success).toBe(true);
    }
  });

  it("rejects invalid period", () => {
    const result = CostQuerySchema.safeParse({ period: "year" });
    expect(result.success).toBe(false);
  });

  it("accepts valid ISO date range", () => {
    const result = CostQuerySchema.safeParse({
      from: "2026-02-01T00:00:00.000Z",
      to: "2026-02-21T00:00:00.000Z",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid date format", () => {
    const result = CostQuerySchema.safeParse({ from: "not-a-date" });
    expect(result.success).toBe(false);
  });

  it("accepts optional filter params", () => {
    const result = CostQuerySchema.safeParse({
      agentId: "agent_123",
      userId: "user_456",
      workflowTemplateId: "wf_789",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty string for agentId", () => {
    const result = CostQuerySchema.safeParse({ agentId: "" });
    expect(result.success).toBe(false);
  });
});

describe("UpdateAgentThresholdsSchema", () => {
  it("validates valid threshold update", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costBudget: 25.0,
      costWarningThreshold: 50,
      costPauseThreshold: 90,
    });
    expect(result.success).toBe(true);
  });

  it("accepts partial updates", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costWarningThreshold: 60,
    });
    expect(result.success).toBe(true);
  });

  it("rejects warning threshold below 1", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costWarningThreshold: 0,
    });
    expect(result.success).toBe(false);
  });

  it("rejects pause threshold above 200", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costPauseThreshold: 201,
    });
    expect(result.success).toBe(false);
  });

  it("rejects negative budget", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costBudget: -5,
    });
    expect(result.success).toBe(false);
  });

  it("accepts empty object (no changes)", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
pnpm vitest run src/lib/validation-costs.test.ts
```

Expected: FAIL — `CostQuerySchema` and `UpdateAgentThresholdsSchema` not exported from `./validation`.

**Step 3: Implement the schemas**

Add to the end of `src/lib/validation.ts` (before the closing, after the skills schemas):

```typescript
// --- Cost Tracking Dashboard Schemas ---

export const CostQuerySchema = z.object({
  period: z.enum(["day", "week", "month"]).default("day"),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  agentId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(), // admin only — enforced at route level
  workflowTemplateId: z.string().min(1).optional(),
});
export type CostQueryInput = z.infer<typeof CostQuerySchema>;

export const UpdateAgentThresholdsSchema = z.object({
  costBudget: z.number().positive().optional(),
  costWarningThreshold: z.number().min(1).max(100).optional(),
  costPauseThreshold: z.number().min(1).max(200).optional(), // >100 allows grace period
});
export type UpdateAgentThresholdsInput = z.infer<typeof UpdateAgentThresholdsSchema>;
```

**Step 4: Run tests to verify they pass**

```bash
pnpm vitest run src/lib/validation-costs.test.ts
```

Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/validation.ts src/lib/validation-costs.test.ts
git commit -m "feat: add CostQuerySchema and UpdateAgentThresholdsSchema for cost dashboard"
```

---

## Task 3: Auth Helper — requireRoleOneOf

**Files:**
- Modify: `src/lib/auth.ts`
- Modify: `src/lib/auth.test.ts`

**Step 1: Write failing test for requireRoleOneOf**

Add to `src/lib/auth.test.ts` (the existing test file):

```typescript
describe("requireRoleOneOf", () => {
  it("returns session when user has one of the allowed roles", async () => {
    // Mock auth() to return a session with role OWNER
    vi.mocked(auth).mockResolvedValue({
      user: { id: "user_1", role: "OWNER", name: "Test", email: "test@blueorange.digital" },
      expires: new Date().toISOString(),
    } as never);

    const { requireRoleOneOf } = await import("./auth");
    const session = await requireRoleOneOf(["ADMIN", "OWNER"]);
    expect(session.user.role).toBe("OWNER");
  });

  it("throws 403 when user role is not in the allowed list", async () => {
    vi.mocked(auth).mockResolvedValue({
      user: { id: "user_1", role: "VIEWER", name: "Test", email: "test@blueorange.digital" },
      expires: new Date().toISOString(),
    } as never);

    const { requireRoleOneOf } = await import("./auth");
    await expect(requireRoleOneOf(["ADMIN", "OWNER"])).rejects.toThrow("Forbidden");
  });
});
```

**Step 2: Run test to verify it fails**

```bash
pnpm vitest run src/lib/auth.test.ts
```

Expected: FAIL — `requireRoleOneOf` not exported.

**Step 3: Implement requireRoleOneOf**

Add to `src/lib/auth.ts` after the `requireRole` function:

```typescript
/**
 * Require one of the specified roles. Throws 401 if not authenticated, 403 if no matching role.
 */
export async function requireRoleOneOf(roles: string[]) {
  const session = await requireAuth();
  if (!roles.includes(session.user?.role ?? "")) {
    throw new AuthError("Forbidden", 403);
  }
  return session;
}
```

**Step 4: Run tests to verify they pass**

```bash
pnpm vitest run src/lib/auth.test.ts
```

Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/auth.ts src/lib/auth.test.ts
git commit -m "feat: add requireRoleOneOf auth helper for multi-role access control"
```

---

## Task 4: Middleware — Protect /api/costs/* Routes

**Files:**
- Modify: `src/middleware.ts`
- Modify: `src/middleware.test.ts` (if exists)

**Step 1: Add /api/costs/* protection to middleware**

In `src/middleware.ts`, add after the `/api/tools` block:

```typescript
  // Protect /api/costs/* routes — require authentication
  if (pathname.startsWith("/api/costs")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
```

**Step 2: Run existing middleware tests**

```bash
pnpm vitest run src/middleware.test.ts
```

Expected: PASS (existing tests unaffected).

**Step 3: Add test for cost routes protection**

Add to the existing middleware test file a test case:

```typescript
it("returns 401 for unauthenticated /api/costs requests", async () => {
  const req = createMockRequest("/api/costs", null); // no session
  const response = await middleware(req);
  expect(response.status).toBe(401);
});

it("allows authenticated /api/costs requests", async () => {
  const req = createMockRequest("/api/costs", mockSession);
  const response = await middleware(req);
  expect(response.status).not.toBe(401);
});
```

**Step 4: Run tests**

```bash
pnpm vitest run src/middleware.test.ts
```

Expected: PASS

**Step 5: Commit**

```bash
git add src/middleware.ts src/middleware.test.ts
git commit -m "security: add middleware auth protection for /api/costs routes"
```

---

## Task 5: CostTrackingService — Upgrade recordUsage + checkBudget

**Files:**
- Modify: `src/server/services/cost-tracking.ts`
- Modify: `src/server/services/cost-tracking.test.ts`

**Step 1: Write failing tests for new recordUsage signature**

Replace the existing `recordUsage` tests in `src/server/services/cost-tracking.test.ts` and add CostEvent mock:

```typescript
// Add to mock at top:
const mockPrisma = {
  agentInstance: {
    findUniqueOrThrow: vi.fn(),
    update: vi.fn(),
  },
  costEvent: {
    create: vi.fn(),
  },
} as unknown as PrismaClient;

// Update makeAgent to include new fields:
const makeAgent = (overrides: Partial<AgentInstance> = {}): AgentInstance => ({
  id: "agent_1",
  personaId: "persona_1",
  workflowTemplateId: "wf_1",
  workflowVersion: 1,
  state: AgentState.RUNNING,
  currentStage: null,
  stageContext: {},
  costBudget: new Prisma.Decimal(10),
  costSpent: new Prisma.Decimal(0),
  costWarningThreshold: new Prisma.Decimal(75),
  costPauseThreshold: new Prisma.Decimal(100),
  costWarningNotifiedAt: null,
  pollingIntervalMin: 30,
  lastActivityAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

// New metadata constant:
const defaultMetadata: CostEventMetadata = {
  userId: "user_1",
  workflowTemplateId: "wf_1",
  inputTokens: 500,
  outputTokens: 200,
};
```

New test cases for `recordUsage`:

```typescript
describe("recordUsage", () => {
  it("creates a CostEvent record alongside incrementing costSpent", async () => {
    const updated = makeAgent({ costSpent: new Prisma.Decimal(2.5) });
    vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(updated);
    vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);

    await service.recordUsage("agent_1", 2.5, defaultMetadata);

    expect(mockPrisma.costEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        agentInstanceId: "agent_1",
        userId: "user_1",
        workflowTemplateId: "wf_1",
        inputTokens: 500,
        outputTokens: 200,
        cost: new Prisma.Decimal(2.5),
        model: "claude-sonnet-4-20250514",
      }),
    });
  });

  it("uses select on update to get threshold fields in single round-trip", async () => {
    const updated = makeAgent({ costSpent: new Prisma.Decimal(2.5) });
    vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(updated);
    vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);

    await service.recordUsage("agent_1", 2.5, defaultMetadata);

    expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          costSpent: true,
          costBudget: true,
          costWarningThreshold: true,
          costPauseThreshold: true,
          costWarningNotifiedAt: true,
        }),
      }),
    );
  });
});
```

**Step 2: Write failing tests for configurable checkBudget**

```typescript
describe("checkBudget (configurable thresholds)", () => {
  it("returns 'ok' when below warning threshold", () => {
    const agent = makeAgent({
      costBudget: new Prisma.Decimal(100),
      costSpent: new Prisma.Decimal(74),
      costWarningThreshold: new Prisma.Decimal(75),
    });
    const status = service.checkBudget(agent);
    expect(status).toBe("ok");
  });

  it("returns 'warning' at exactly warning threshold", () => {
    const agent = makeAgent({
      costBudget: new Prisma.Decimal(100),
      costSpent: new Prisma.Decimal(75),
      costWarningThreshold: new Prisma.Decimal(75),
    });
    const status = service.checkBudget(agent);
    expect(status).toBe("warning");
  });

  it("returns 'exceeded' at pause threshold", () => {
    const agent = makeAgent({
      costBudget: new Prisma.Decimal(100),
      costSpent: new Prisma.Decimal(100),
      costPauseThreshold: new Prisma.Decimal(100),
    });
    const status = service.checkBudget(agent);
    expect(status).toBe("exceeded");
  });

  it("respects custom warning threshold", () => {
    const agent = makeAgent({
      costBudget: new Prisma.Decimal(100),
      costSpent: new Prisma.Decimal(50),
      costWarningThreshold: new Prisma.Decimal(50),
    });
    const status = service.checkBudget(agent);
    expect(status).toBe("warning");
  });

  it("respects custom pause threshold above 100%", () => {
    const agent = makeAgent({
      costBudget: new Prisma.Decimal(100),
      costSpent: new Prisma.Decimal(110),
      costPauseThreshold: new Prisma.Decimal(120),
    });
    const status = service.checkBudget(agent);
    expect(status).toBe("warning");
  });

  it("returns 'warning' without re-sending Slack when already notified", async () => {
    const agent = makeAgent({
      costBudget: new Prisma.Decimal(100),
      costSpent: new Prisma.Decimal(76),
      costWarningThreshold: new Prisma.Decimal(75),
      costWarningNotifiedAt: new Date("2026-02-20T00:00:00Z"), // already notified
    });
    vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(agent);
    vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);

    await service.recordUsage("agent_1", 1.0, defaultMetadata);

    // checkBudget returns "warning" but Slack should NOT be called (already notified)
    expect(mockSlack.postMessage).not.toHaveBeenCalled();
    // costWarningNotifiedAt should NOT be updated again
    expect(mockPrisma.agentInstance.update).toHaveBeenCalledTimes(1); // only the costSpent increment
  });
});
```

**Step 3: Run tests to verify they fail**

```bash
pnpm vitest run src/server/services/cost-tracking.test.ts
```

Expected: FAIL — `CostEventMetadata` not found, `checkBudget` signature mismatch.

**Step 4: Implement the upgraded CostTrackingService**

Replace `src/server/services/cost-tracking.ts`:

```typescript
import type { PrismaClient, AgentInstance } from "@prisma/client";
import { AgentState, Prisma } from "@prisma/client";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { SlackAdapter } from "../integrations/slack/adapter";
import { eventEmitter } from "./event-emitter";

export type BudgetStatus = "ok" | "warning" | "exceeded";

export interface CostEventMetadata {
  userId: string;
  workflowTemplateId: string;
  stageName?: string;
  inputTokens: number;
  outputTokens: number;
  model?: string;
}

export interface AgentCostBreakdown {
  budget: Prisma.Decimal;
  spent: Prisma.Decimal;
  percentage: number;
}

export interface TimeSeriesBucket {
  date: string;
  cost: number;
  tokens: number;
}

export interface TimeSeriesResult {
  series: TimeSeriesBucket[];
  total: { cost: number; tokens: number };
}

/** Fields needed for checkBudget — avoids full AgentInstance dependency */
interface BudgetCheckFields {
  id: string;
  costSpent: Prisma.Decimal;
  costBudget: Prisma.Decimal;
  costWarningThreshold: Prisma.Decimal;
  costPauseThreshold: Prisma.Decimal;
  costWarningNotifiedAt: Date | null;
}

export class CostTrackingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly lifecycle: AgentLifecycleService,
    private readonly slack?: SlackAdapter,
  ) {}

  async recordUsage(
    agentId: string,
    cost: number,
    metadata: CostEventMetadata,
  ): Promise<void> {
    // Single round-trip: increment costSpent and return threshold fields
    const agent = await this.prisma.agentInstance.update({
      where: { id: agentId },
      data: {
        costSpent: { increment: new Prisma.Decimal(cost) },
      },
      select: {
        id: true,
        costSpent: true,
        costBudget: true,
        costWarningThreshold: true,
        costPauseThreshold: true,
        costWarningNotifiedAt: true,
      },
    });

    // Create cost event record
    await this.prisma.costEvent.create({
      data: {
        agentInstanceId: agentId,
        userId: metadata.userId,
        workflowTemplateId: metadata.workflowTemplateId,
        stageName: metadata.stageName,
        inputTokens: metadata.inputTokens,
        outputTokens: metadata.outputTokens,
        cost: new Prisma.Decimal(cost),
        model: metadata.model ?? "claude-sonnet-4-20250514",
      },
    });

    const status = this.checkBudget(agent);
    if (status === "exceeded" || (status === "warning" && !agent.costWarningNotifiedAt)) {
      // Fetch agent name for alert events (only when needed — not on every recording)
      const agentWithPersona = await this.prisma.agentInstance.findUniqueOrThrow({
        where: { id: agentId },
        select: { persona: { select: { name: true, slackChannelId: true } } },
      });
      const agentName = agentWithPersona.persona.name;
      const channelId = agentWithPersona.persona.slackChannelId;

      if (status === "exceeded") {
        await this.autoPause(agentId, agent, agentName, channelId);
      } else {
        await this.sendWarning(agentId, agent, agentName, channelId);
      }
    }
  }

  /**
   * Check budget status using agent data directly (no DB fetch).
   * Accepts agent data object — caller passes post-update fields.
   */
  checkBudget(agent: BudgetCheckFields): BudgetStatus {
    const spent = new Prisma.Decimal(agent.costSpent.toString());
    const budget = new Prisma.Decimal(agent.costBudget.toString());
    const percentage = budget.isZero()
      ? 100
      : spent.div(budget).mul(100).toNumber();

    const pauseThreshold = Number(agent.costPauseThreshold);
    const warningThreshold = Number(agent.costWarningThreshold);

    if (percentage >= pauseThreshold) return "exceeded";
    if (percentage >= warningThreshold) return "warning";
    return "ok";
  }

  async getAgentCosts(agentId: string): Promise<AgentCostBreakdown> {
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
    });

    const spent = new Prisma.Decimal(agent.costSpent.toString());
    const budget = new Prisma.Decimal(agent.costBudget.toString());
    const percentage = budget.isZero()
      ? 100
      : spent.div(budget).mul(100).toNumber();

    return { budget, spent, percentage };
  }

  private async autoPause(
    agentId: string,
    agent: BudgetCheckFields,
    agentName: string,
    channelId: string | null,
  ): Promise<void> {
    await this.lifecycle.transition(agentId, AgentState.PAUSED, "system");

    eventEmitter.emit("costs", {
      type: "cost_alert",
      data: {
        agentId,
        agentName,
        alertLevel: "exceeded",
        budgetUtilization: Number(agent.costSpent) / Number(agent.costBudget) * 100,
        costSpent: Number(agent.costSpent),
        costBudget: Number(agent.costBudget),
      },
      timestamp: new Date().toISOString(),
    });

    if (this.slack && channelId) {
      await this.slack.postMessage(
        channelId,
        `Agent ${agentName} has been auto-paused: budget exceeded (${Number(agent.costSpent).toFixed(2)}/${Number(agent.costBudget).toFixed(2)}). Review and adjust the budget to resume.`,
      );
    }
  }

  private async sendWarning(
    agentId: string,
    agent: BudgetCheckFields,
    agentName: string,
    channelId: string | null,
  ): Promise<void> {
    const percentage = Number(agent.costSpent) / Number(agent.costBudget) * 100;

    // Mark warning as sent
    await this.prisma.agentInstance.update({
      where: { id: agentId },
      data: { costWarningNotifiedAt: new Date() },
    });

    eventEmitter.emit("costs", {
      type: "cost_alert",
      data: {
        agentId,
        agentName,
        alertLevel: "warning",
        budgetUtilization: percentage,
        costSpent: Number(agent.costSpent),
        costBudget: Number(agent.costBudget),
      },
      timestamp: new Date().toISOString(),
    });

    if (this.slack && channelId) {
      await this.slack.postMessage(
        channelId,
        `Warning: Agent ${agentName} has used ${percentage.toFixed(0)}% of its $${Number(agent.costBudget).toFixed(2)} budget ($${Number(agent.costSpent).toFixed(2)} spent).`,
      );
    }
  }
}
```

**Step 5: Run tests to verify they pass**

```bash
pnpm vitest run src/server/services/cost-tracking.test.ts
```

Expected: PASS

**Step 6: Run full test suite**

```bash
pnpm vitest run
```

Expected: PASS (some tests that call `recordUsage` in other files may need signature updates — fix any that break by adding the required `metadata` parameter).

**Step 7: Commit**

```bash
git add src/server/services/cost-tracking.ts src/server/services/cost-tracking.test.ts
git commit -m "feat: upgrade CostTrackingService with CostEvent recording, configurable thresholds, and SSE alerts"
```

---

## Task 6: CostTrackingService — Query Methods (getTimeSeries, getAggregate, getUserCosts, getTeamCosts)

**Files:**
- Modify: `src/server/services/cost-tracking.ts`
- Modify: `src/server/services/cost-tracking.test.ts`

**Step 1: Write failing tests for getTimeSeries**

```typescript
describe("getTimeSeries", () => {
  it("returns daily cost buckets for a date range", async () => {
    const now = new Date("2026-02-21T00:00:00Z");
    const events = [
      { agentInstanceId: "a1", cost: new Prisma.Decimal(1.5), inputTokens: 500, outputTokens: 200, timestamp: now },
      { agentInstanceId: "a1", cost: new Prisma.Decimal(2.0), inputTokens: 600, outputTokens: 300, timestamp: now },
    ];
    vi.mocked(mockPrisma.costEvent.findMany).mockResolvedValue(events as never);

    const result = await service.getTimeSeries({ period: "day" });
    expect(result.series).toHaveLength(1);
    expect(result.series[0].cost).toBe(3.5);
    expect(result.total.cost).toBe(3.5);
  });

  it("filters by agentId when provided", async () => {
    vi.mocked(mockPrisma.costEvent.findMany).mockResolvedValue([]);

    await service.getTimeSeries({ period: "day", agentId: "agent_1" });

    expect(mockPrisma.costEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          agentInstanceId: "agent_1",
        }),
      }),
    );
  });

  it("scopes to owner when ownerUserId provided", async () => {
    vi.mocked(mockPrisma.costEvent.findMany).mockResolvedValue([]);

    await service.getTimeSeries({ period: "day" }, "user_1");

    expect(mockPrisma.costEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          agentInstance: { persona: { ownerUserId: "user_1" } },
        }),
      }),
    );
  });

  it("aggregates to weekly buckets when period is week", async () => {
    const monday = new Date("2026-02-16T10:00:00Z"); // Monday
    const wednesday = new Date("2026-02-18T14:00:00Z"); // Wednesday (same week)
    const events = [
      { cost: new Prisma.Decimal(1.0), inputTokens: 100, outputTokens: 50, timestamp: monday },
      { cost: new Prisma.Decimal(2.0), inputTokens: 200, outputTokens: 100, timestamp: wednesday },
    ];
    vi.mocked(mockPrisma.costEvent.findMany).mockResolvedValue(events as never);

    const result = await service.getTimeSeries({ period: "week" });
    expect(result.series).toHaveLength(1); // same week → single bucket
    expect(result.series[0].cost).toBe(3.0);
  });
});
```

**Step 2: Write failing tests for getAggregate**

```typescript
describe("getAggregate", () => {
  it("returns total cost and token counts for a filter set", async () => {
    vi.mocked(mockPrisma.costEvent.aggregate).mockResolvedValue({
      _sum: { cost: new Prisma.Decimal(15.5), inputTokens: 5000, outputTokens: 2000 },
      _count: { _all: 25 },
    } as never);

    const result = await service.getAggregate({ period: "day" });
    expect(result.totalCost).toBe(15.5);
    expect(result.totalTokens).toBe(7000);
    expect(result.eventCount).toBe(25);
  });

  it("scopes to owner when ownerUserId provided", async () => {
    vi.mocked(mockPrisma.costEvent.aggregate).mockResolvedValue({
      _sum: { cost: new Prisma.Decimal(0), inputTokens: 0, outputTokens: 0 },
      _count: { _all: 0 },
    } as never);

    await service.getAggregate({ period: "day" }, "user_1");

    expect(mockPrisma.costEvent.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          agentInstance: { persona: { ownerUserId: "user_1" } },
        }),
      }),
    );
  });
});
```

**Step 3: Write failing tests for getUserCosts**

```typescript
describe("getUserCosts", () => {
  it("returns per-user cost rollup with agent counts", async () => {
    vi.mocked(mockPrisma.costEvent.groupBy).mockResolvedValue([
      { userId: "user_1", _sum: { cost: new Prisma.Decimal(5.0) }, _count: { _all: 10 } },
      { userId: "user_2", _sum: { cost: new Prisma.Decimal(3.0) }, _count: { _all: 7 } },
    ] as never);
    vi.mocked(mockPrisma.user.findMany).mockResolvedValue([
      { id: "user_1", name: "Alice" },
      { id: "user_2", name: "Bob" },
    ] as never);
    vi.mocked(mockPrisma.agentInstance.groupBy).mockResolvedValue([
      { _count: { _all: 3 }, personaId: "p1" },  // mocked for distinct agent count
    ] as never);
    // Mock for per-user agent count
    vi.mocked(mockPrisma.agentInstance.count)
      .mockResolvedValueOnce(3)  // user_1
      .mockResolvedValueOnce(2); // user_2

    const result = await service.getUserCosts();
    expect(result).toHaveLength(2);
    expect(result[0].userId).toBe("user_1");
    expect(result[0].totalCost).toBe(5.0);
    expect(result[0].name).toBe("Alice");
    expect(result[0].agentCount).toBe(3);
  });
});
```

**Step 4: Write failing tests for getTeamCosts**

```typescript
describe("getTeamCosts", () => {
  it("returns per-user cost rollup with agent counts and team totals including tokens", async () => {
    vi.mocked(mockPrisma.costEvent.groupBy).mockResolvedValue([
      { userId: "user_1", _sum: { cost: new Prisma.Decimal(5.0) }, _count: { _all: 10 } },
      { userId: "user_2", _sum: { cost: new Prisma.Decimal(3.0) }, _count: { _all: 7 } },
    ] as never);
    vi.mocked(mockPrisma.user.findMany).mockResolvedValue([
      { id: "user_1", name: "Alice" },
      { id: "user_2", name: "Bob" },
    ] as never);
    vi.mocked(mockPrisma.agentInstance.count)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(2);
    vi.mocked(mockPrisma.costEvent.aggregate).mockResolvedValue({
      _sum: { cost: new Prisma.Decimal(8.0), inputTokens: 5000, outputTokens: 2000 },
      _count: { _all: 17 },
    } as never);

    const result = await service.getTeamCosts();
    expect(result.users).toHaveLength(2);
    expect(result.users[0].agentCount).toBe(3);
    expect(result.users[0].avgCostPerAgent).toBeCloseTo(1.67, 1);
    expect(result.teamTotal.cost).toBe(8.0);
    expect(result.teamTotal.tokens).toBe(7000);
    expect(result.teamTotal.activeAgents).toBe(5);
  });
});
```

**Step 5: Run tests to verify they fail**

```bash
pnpm vitest run src/server/services/cost-tracking.test.ts
```

Expected: FAIL — `getAggregate`, `getUserCosts` methods don't exist yet, `getTeamCosts` signature differs.

**Step 6: Implement getTimeSeries, getAggregate, getUserCosts, and getTeamCosts**

Add to `CostTrackingService`:

```typescript
async getTimeSeries(
  filters: CostQueryInput,
  ownerUserId?: string,
): Promise<TimeSeriesResult> {
  const where = this.buildWhereClause(filters, ownerUserId);

  const events = await this.prisma.costEvent.findMany({
    where,
    select: {
      cost: true,
      inputTokens: true,
      outputTokens: true,
      timestamp: true,
    },
    orderBy: { timestamp: "asc" },
  });

  // Application-level bucketing
  const bucketMap = new Map<string, { cost: number; tokens: number }>();
  for (const event of events) {
    const key = this.bucketKey(event.timestamp, filters.period ?? "day");
    const existing = bucketMap.get(key) ?? { cost: 0, tokens: 0 };
    existing.cost += Number(event.cost);
    existing.tokens += event.inputTokens + event.outputTokens;
    bucketMap.set(key, existing);
  }

  const series = Array.from(bucketMap.entries()).map(([date, data]) => ({
    date,
    cost: Math.round(data.cost * 1000000) / 1000000,
    tokens: data.tokens,
  }));

  const total = {
    cost: series.reduce((sum, b) => sum + b.cost, 0),
    tokens: series.reduce((sum, b) => sum + b.tokens, 0),
  };

  return { series, total };
}

async getAggregate(
  filters: CostQueryInput,
  ownerUserId?: string,
): Promise<{ totalCost: number; totalTokens: number; eventCount: number }> {
  const where = this.buildWhereClause(filters, ownerUserId);

  const result = await this.prisma.costEvent.aggregate({
    where,
    _sum: { cost: true, inputTokens: true, outputTokens: true },
    _count: { _all: true },
  });

  return {
    totalCost: Number(result._sum.cost ?? 0),
    totalTokens: (result._sum.inputTokens ?? 0) + (result._sum.outputTokens ?? 0),
    eventCount: result._count._all,
  };
}

async getUserCosts(dateRange?: { from?: string; to?: string }) {
  const where: Record<string, unknown> = {};
  if (dateRange?.from) where.timestamp = { ...((where.timestamp as object) ?? {}), gte: new Date(dateRange.from) };
  if (dateRange?.to) where.timestamp = { ...((where.timestamp as object) ?? {}), lte: new Date(dateRange.to) };

  const grouped = await this.prisma.costEvent.groupBy({
    by: ["userId"],
    where,
    _sum: { cost: true },
    _count: { _all: true },
  });

  const userIds = grouped.map((g) => g.userId);
  const users = await this.prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u.name]));

  // Get agent count per user
  const userCosts = await Promise.all(
    grouped.map(async (g) => {
      const agentCount = await this.prisma.agentInstance.count({
        where: { persona: { ownerUserId: g.userId } },
      });
      const totalCost = Number(g._sum.cost ?? 0);
      return {
        userId: g.userId,
        name: userMap.get(g.userId) ?? "Unknown",
        totalCost,
        agentCount,
        avgCostPerAgent: agentCount > 0 ? totalCost / agentCount : 0,
      };
    }),
  );

  return userCosts;
}

async getTeamCosts(dateRange?: { from?: string; to?: string }) {
  const userCosts = await this.getUserCosts(dateRange);

  const totalCost = userCosts.reduce((sum, u) => sum + u.totalCost, 0);
  const totalAgents = userCosts.reduce((sum, u) => sum + u.agentCount, 0);

  // Get token totals from CostEvent aggregate
  const aggregate = await this.getAggregate({
    period: "day",
    from: dateRange?.from,
    to: dateRange?.to,
  });

  return {
    users: userCosts,
    teamTotal: {
      cost: totalCost,
      tokens: aggregate.totalTokens,
      activeAgents: totalAgents,
    },
  };
}

private buildWhereClause(filters: CostQueryInput, ownerUserId?: string) {
  const where: Record<string, unknown> = {};
  if (filters.agentId) where.agentInstanceId = filters.agentId;
  if (filters.userId) where.userId = filters.userId;
  if (filters.workflowTemplateId) where.workflowTemplateId = filters.workflowTemplateId;
  if (filters.from) where.timestamp = { ...((where.timestamp as object) ?? {}), gte: new Date(filters.from) };
  if (filters.to) where.timestamp = { ...((where.timestamp as object) ?? {}), lte: new Date(filters.to) };
  if (ownerUserId) where.agentInstance = { persona: { ownerUserId } };
  return where;
}

private bucketKey(date: Date, period: string): string {
  const d = new Date(date);
  if (period === "day") return d.toISOString().slice(0, 10);
  if (period === "week") {
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(d.setDate(diff)).toISOString().slice(0, 10);
  }
  return d.toISOString().slice(0, 7); // month
}
```

Add the import at the top of the file:

```typescript
import type { CostQueryInput } from "@/lib/validation";
```

Add the `findMany`, `groupBy`, `aggregate`, and `count` mocks to `mockPrisma` in the test file:

```typescript
costEvent: {
  create: vi.fn(),
  findMany: vi.fn(),
  groupBy: vi.fn(),
  aggregate: vi.fn(),
},
agentInstance: {
  findUniqueOrThrow: vi.fn(),
  update: vi.fn(),
  count: vi.fn(),
},
user: {
  findMany: vi.fn(),
},
```

**Step 7: Run tests**

```bash
pnpm vitest run src/server/services/cost-tracking.test.ts
```

Expected: PASS

**Step 8: Commit**

```bash
git add src/server/services/cost-tracking.ts src/server/services/cost-tracking.test.ts
git commit -m "feat: add getTimeSeries, getAggregate, getUserCosts, and getTeamCosts query methods"
```

---

## Task 7: API Routes — Cost Endpoints

**Files:**
- Create: `src/app/api/costs/route.ts`
- Create: `src/app/api/costs/route.test.ts`
- Create: `src/app/api/costs/time-series/route.ts`
- Create: `src/app/api/costs/team/route.ts`
- Create: `src/app/api/costs/agents/[id]/route.ts`

**Step 1: Write failing tests for GET /api/costs**

`src/app/api/costs/route.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  AuthError: class extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    agentInstance: { findMany: vi.fn() },
    costEvent: { aggregate: vi.fn() },
  },
}));

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

const makeRequest = (params?: Record<string, string>) => {
  const url = new URL("http://localhost/api/costs");
  if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return new NextRequest(url);
};

describe("GET /api/costs", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 403 for VIEWER role", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "VIEWER" },
    } as never);

    const res = await GET(makeRequest());
    expect(res.status).toBe(403);
  });

  it("returns agent cost data for ADMIN", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findMany).mockResolvedValue([
      {
        id: "a1",
        costBudget: { toString: () => "10" },
        costSpent: { toString: () => "4.5" },
        costWarningThreshold: { toString: () => "75" },
        costPauseThreshold: { toString: () => "100" },
        persona: { name: "Scout", ownerUserId: "u1" },
        workflowTemplate: { name: "ABM BDR" },
      },
    ] as never);
    vi.mocked(prisma.costEvent.aggregate).mockResolvedValue({
      _sum: { inputTokens: 5000, outputTokens: 2000 },
    } as never);

    const res = await GET(makeRequest());
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.agents).toHaveLength(1);
    expect(json.agents[0].agentId).toBe("a1");
    expect(json.summary.totalCost).toBe(4.5);
    expect(json.summary.totalTokens).toBeGreaterThanOrEqual(0);
  });

  it("filters to own agents for OWNER role", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.agentInstance.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.costEvent.aggregate).mockResolvedValue({
      _sum: { inputTokens: 0, outputTokens: 0 },
    } as never);

    await GET(makeRequest());

    expect(prisma.agentInstance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { persona: { ownerUserId: "u1" } },
      }),
    );
  });

  it("returns 403 when non-admin passes userId param", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);

    const res = await GET(makeRequest({ userId: "u2" }));
    expect(res.status).toBe(403);
  });

  it("allows admin to filter by userId", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.costEvent.aggregate).mockResolvedValue({
      _sum: { inputTokens: 0, outputTokens: 0 },
    } as never);

    const res = await GET(makeRequest({ userId: "u2" }));
    expect(res.status).toBe(200);
  });

  it("returns 400 for invalid query params", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);

    const res = await GET(makeRequest({ period: "year" }));
    expect(res.status).toBe(400);
  });
});
```

Create `src/app/api/costs/time-series/route.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  AuthError: class extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock("@/server/services/cost-tracking", () => ({
  costTrackingService: {
    getTimeSeries: vi.fn(),
  },
}));

import { requireAuth } from "@/lib/auth";
import { costTrackingService } from "@/server/services/cost-tracking";

const makeRequest = (params?: Record<string, string>) => {
  const url = new URL("http://localhost/api/costs/time-series");
  if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return new NextRequest(url);
};

describe("GET /api/costs/time-series", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns time series data for ADMIN", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(costTrackingService.getTimeSeries).mockResolvedValue({
      series: [{ date: "2026-02-20", cost: 1.23, tokens: 45000 }],
      total: { cost: 1.23, tokens: 45000 },
    });

    const res = await GET(makeRequest());
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.series).toHaveLength(1);
  });

  it("passes ownerUserId for OWNER role", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(costTrackingService.getTimeSeries).mockResolvedValue({
      series: [],
      total: { cost: 0, tokens: 0 },
    });

    await GET(makeRequest());

    expect(costTrackingService.getTimeSeries).toHaveBeenCalledWith(
      expect.anything(),
      "u1", // ownerUserId passed for OWNER
    );
  });

  it("returns team totals for VIEWER (no agentId/userId filters)", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "VIEWER" },
    } as never);
    vi.mocked(costTrackingService.getTimeSeries).mockResolvedValue({
      series: [],
      total: { cost: 0, tokens: 0 },
    });

    const res = await GET(makeRequest({ agentId: "a1" }));
    // VIEWER should not be able to filter by agentId — gets team totals only
    expect(costTrackingService.getTimeSeries).toHaveBeenCalledWith(
      expect.not.objectContaining({ agentId: "a1" }),
      undefined,
    );
  });
});
```

Create `src/app/api/costs/team/route.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  requireRoleOneOf: vi.fn(),
  AuthError: class extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock("@/server/services/cost-tracking", () => ({
  costTrackingService: {
    getTeamCosts: vi.fn(),
  },
}));

import { requireRoleOneOf } from "@/lib/auth";
import { costTrackingService } from "@/server/services/cost-tracking";

describe("GET /api/costs/team", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns team costs for ADMIN", async () => {
    vi.mocked(requireRoleOneOf).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(costTrackingService.getTeamCosts).mockResolvedValue({
      users: [{ userId: "u1", name: "Alice", totalCost: 5.0, agentCount: 3, avgCostPerAgent: 1.67 }],
      teamTotal: { cost: 5.0, tokens: 0, activeAgents: 3 },
    });

    const req = new NextRequest("http://localhost/api/costs/team");
    const res = await GET(req);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.users).toHaveLength(1);
  });

  it("returns 403 for non-ADMIN", async () => {
    vi.mocked(requireRoleOneOf).mockRejectedValue(
      Object.assign(new Error("Forbidden"), { status: 403 }),
    );

    const req = new NextRequest("http://localhost/api/costs/team");
    const res = await GET(req);
    expect(res.status).toBe(403);
  });
});
```

Create `src/app/api/costs/agents/[id]/route.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  AuthError: class extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    agentInstance: { findUniqueOrThrow: vi.fn() },
    costEvent: { findMany: vi.fn() },
  },
}));

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

describe("GET /api/costs/agents/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns cost events for own agent (OWNER)", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
      id: "a1",
      persona: { ownerUserId: "u1" },
    } as never);
    vi.mocked(prisma.costEvent.findMany).mockResolvedValue([] as never);

    const req = new NextRequest("http://localhost/api/costs/agents/a1");
    const res = await GET(req, { params: { id: "a1" } });
    expect(res.status).toBe(200);
  });

  it("returns 403 for OWNER accessing another user's agent (IDOR)", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
      id: "a1",
      persona: { ownerUserId: "u2" }, // different owner
    } as never);

    const req = new NextRequest("http://localhost/api/costs/agents/a1");
    const res = await GET(req, { params: { id: "a1" } });
    expect(res.status).toBe(403);
  });

  it("allows ADMIN to access any agent", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
      id: "a1",
      persona: { ownerUserId: "u2" },
    } as never);
    vi.mocked(prisma.costEvent.findMany).mockResolvedValue([] as never);

    const req = new NextRequest("http://localhost/api/costs/agents/a1");
    const res = await GET(req, { params: { id: "a1" } });
    expect(res.status).toBe(200);
  });

  it("returns 403 for VIEWER", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "VIEWER" },
    } as never);

    const req = new NextRequest("http://localhost/api/costs/agents/a1");
    const res = await GET(req, { params: { id: "a1" } });
    expect(res.status).toBe(403);
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
pnpm vitest run src/app/api/costs/
```

Expected: FAIL — route files don't exist yet.

**Step 3: Implement GET /api/costs**

`src/app/api/costs/route.ts`:
```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CostQuerySchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const session = await requireAuth();
    const role = session.user.role;

    // Viewer cannot access aggregate cost data
    if (role === "VIEWER") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const parsed = CostQuerySchema.safeParse(Object.fromEntries(searchParams));
    if (!parsed.success) {
      return NextResponse.json({ error: "Validation error", details: parsed.error.flatten() }, { status: 400 });
    }

    // userId param is admin-only
    if (parsed.data.userId && role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const where = role === "ADMIN"
      ? {}
      : { persona: { ownerUserId: session.user.id } };

    const agents = await prisma.agentInstance.findMany({
      where,
      include: { persona: true, workflowTemplate: true },
    });

    const agentData = agents.map((a) => ({
      agentId: a.id,
      agentName: a.persona.name,
      personaName: a.persona.name,
      workflowName: a.workflowTemplate.name,
      costBudget: Number(a.costBudget),
      costSpent: Number(a.costSpent),
      budgetUtilization: Number(a.costBudget) > 0
        ? (Number(a.costSpent) / Number(a.costBudget)) * 100
        : 0,
      status: Number(a.costSpent) / Number(a.costBudget) * 100 >= Number(a.costPauseThreshold)
        ? "exceeded"
        : Number(a.costSpent) / Number(a.costBudget) * 100 >= Number(a.costWarningThreshold)
        ? "warning"
        : "ok",
      costWarningThreshold: Number(a.costWarningThreshold),
      costPauseThreshold: Number(a.costPauseThreshold),
    }));

    const totalCost = agentData.reduce((sum, a) => sum + a.costSpent, 0);

    // Get totalTokens from CostEvent aggregate (not available on AgentInstance)
    const tokenAggregate = await prisma.costEvent.aggregate({
      where: role === "ADMIN" ? {} : {
        agentInstance: { persona: { ownerUserId: session.user.id } },
      },
      _sum: { inputTokens: true, outputTokens: true },
    });
    const totalTokens = (tokenAggregate._sum.inputTokens ?? 0) + (tokenAggregate._sum.outputTokens ?? 0);

    return NextResponse.json({
      agents: agentData,
      summary: {
        totalCost,
        totalTokens,
        activeAgents: agentData.length,
        avgCostPerAgent: agentData.length > 0 ? totalCost / agentData.length : 0,
      },
    });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 3: Implement GET /api/costs/time-series**

Same pattern — calls `CostTrackingService.getTimeSeries()` with RBAC enforcement. Owner passes `session.user.id` as `ownerUserId`.

**Step 4: Implement GET /api/costs/team**

Admin-only. Calls `CostTrackingService.getTeamCosts()`.

**Step 5: Implement GET /api/costs/agents/[id]**

Returns cost events for a specific agent. IDOR check: verify `agent.persona.ownerUserId === session.user.id` for non-admins.

**Step 6: Run tests**

```bash
pnpm vitest run src/app/api/costs/
```

Expected: PASS

**Step 7: Commit**

```bash
git add src/app/api/costs/
git commit -m "feat: add cost API routes with RBAC enforcement (/api/costs, time-series, team, agents/[id])"
```

---

## Task 8: PATCH /api/agents/[id] — Accept Threshold Updates

**Files:**
- Modify: `src/app/api/agents/[id]/route.ts`

**Step 1: Write failing tests for threshold updates**

Add to existing `src/app/api/agents/[id]/route.test.ts`:

```typescript
describe("PATCH /api/agents/[id] — threshold updates", () => {
  it("accepts costBudget, costWarningThreshold, costPauseThreshold", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
      id: "a1",
      persona: { ownerUserId: "u1" },
    } as never);
    vi.mocked(prisma.agentInstance.update).mockResolvedValue({
      id: "a1",
      costBudget: 25.0,
      costWarningThreshold: 60,
      costPauseThreshold: 90,
    } as never);

    const req = new NextRequest("http://localhost/api/agents/a1", {
      method: "PATCH",
      body: JSON.stringify({
        costBudget: 25.0,
        costWarningThreshold: 60,
        costPauseThreshold: 90,
      }),
    });
    const res = await PATCH(req, { params: { id: "a1" } });
    expect(res.status).toBe(200);

    expect(prisma.agentInstance.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          costBudget: 25.0,
          costWarningThreshold: 60,
          costPauseThreshold: 90,
        }),
      }),
    );
  });

  it("clears costWarningNotifiedAt when costBudget is updated", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
      id: "a1",
      persona: { ownerUserId: "u1" },
    } as never);
    vi.mocked(prisma.agentInstance.update).mockResolvedValue({ id: "a1" } as never);

    const req = new NextRequest("http://localhost/api/agents/a1", {
      method: "PATCH",
      body: JSON.stringify({ costBudget: 50.0 }),
    });
    await PATCH(req, { params: { id: "a1" } });

    expect(prisma.agentInstance.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          costBudget: 50.0,
          costWarningNotifiedAt: null, // reset on budget change
        }),
      }),
    );
  });

  it("rejects invalid threshold values", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);

    const req = new NextRequest("http://localhost/api/agents/a1", {
      method: "PATCH",
      body: JSON.stringify({ costWarningThreshold: 0 }), // below min of 1
    });
    const res = await PATCH(req, { params: { id: "a1" } });
    expect(res.status).toBe(400);
  });

  it("allows OWNER to update thresholds on own agent", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
      id: "a1",
      persona: { ownerUserId: "u1" },
    } as never);
    vi.mocked(prisma.agentInstance.update).mockResolvedValue({ id: "a1" } as never);

    const req = new NextRequest("http://localhost/api/agents/a1", {
      method: "PATCH",
      body: JSON.stringify({ costWarningThreshold: 80 }),
    });
    const res = await PATCH(req, { params: { id: "a1" } });
    expect(res.status).toBe(200);
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
pnpm vitest run src/app/api/agents/
```

Expected: FAIL — threshold fields not accepted by PATCH handler.

**Step 3: Update PATCH handler**

In the existing PATCH handler, check if body contains threshold fields. If so, validate with `UpdateAgentThresholdsSchema` and update directly (no state transition needed):

```typescript
// Check if this is a threshold update (not a state transition)
const thresholdParsed = UpdateAgentThresholdsSchema.safeParse(body);
if (thresholdParsed.success && Object.keys(thresholdParsed.data).length > 0) {
  const data: Record<string, unknown> = {};
  if (thresholdParsed.data.costBudget !== undefined) {
    data.costBudget = thresholdParsed.data.costBudget;
    data.costWarningNotifiedAt = null; // Reset warning on budget change
  }
  if (thresholdParsed.data.costWarningThreshold !== undefined) {
    data.costWarningThreshold = thresholdParsed.data.costWarningThreshold;
  }
  if (thresholdParsed.data.costPauseThreshold !== undefined) {
    data.costPauseThreshold = thresholdParsed.data.costPauseThreshold;
  }

  const updated = await prisma.agentInstance.update({
    where: { id },
    data,
    include: { persona: true, workflowTemplate: true },
  });
  return NextResponse.json(updated);
}
```

**Step 3: Run tests**

```bash
pnpm vitest run src/app/api/agents/
```

Expected: PASS

**Step 4: Commit**

```bash
git add src/app/api/agents/
git commit -m "feat: accept cost threshold updates in PATCH /api/agents/[id]"
```

---

## Task 9: Install recharts + Dashboard Page

**Files:**
- Create: `src/app/dashboard/costs/page.tsx`
- Create: `src/components/cost-summary-cards.tsx`
- Create: `src/components/burn-rate-chart.tsx`
- Create: `src/components/cost-table.tsx`
- Create: `src/components/threshold-config.tsx`
- Create: `src/components/alert-log.tsx`
- Modify: `src/components/sidebar.tsx`

**Step 1: Install recharts**

```bash
pnpm add recharts
```

**Step 2: Add Costs nav item to sidebar**

In `src/components/sidebar.tsx`, add import for `DollarSign` from lucide-react and add nav item after Approvals:

```typescript
import { DollarSign } from "lucide-react";

// In navItems array, after Approvals:
{ href: "/dashboard/costs", label: "Costs", icon: DollarSign },
```

**Step 3: Implement CostSummaryCards component**

`src/components/cost-summary-cards.tsx`:
```tsx
interface CostSummary {
  totalCost: number;
  activeAgents: number;
  avgCostPerAgent: number;
  // Budget utilization is computed from agent data
}

export function CostSummaryCards({ summary }: { summary: CostSummary }) {
  // 4 stat cards: Total Spend, Active Agents, Avg Cost/Agent, Budget Utilization
  // Use same card styling as agent detail page (rounded-lg border bg-white p-5)
}
```

**Step 4: Implement BurnRateChart component**

`src/components/burn-rate-chart.tsx`:
```tsx
"use client";

import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { useState } from "react";

interface BurnRateChartProps {
  initialData: { date: string; cost: number; tokens: number }[];
}

export function BurnRateChart({ initialData }: BurnRateChartProps) {
  const [period, setPeriod] = useState<"day" | "week" | "month">("day");
  // Period toggle buttons + AreaChart
  // Fetches new data on period change via client-side fetch to /api/costs/time-series
}
```

**Step 5: Implement CostTable component**

`src/components/cost-table.tsx` — reusable sortable table. Accept generic row data and column definitions.

**Step 6: Implement ThresholdConfig component**

`src/components/threshold-config.tsx` — inline form with warning/pause threshold inputs. PATCHes `/api/agents/[id]` on save.

**Step 7: Implement AlertLog component**

`src/components/alert-log.tsx`:
```tsx
"use client";

import { useEffect, useState } from "react";

interface CostAlert {
  agentId: string;
  agentName: string;
  alertLevel: "warning" | "exceeded";
  budgetUtilization: number;
  costSpent: number;
  costBudget: number;
  timestamp: string;
}

export function AlertLog({ initialAlerts }: { initialAlerts: CostAlert[] }) {
  const [alerts, setAlerts] = useState<CostAlert[]>(initialAlerts);

  // Subscribe to SSE cost_alert events for real-time updates
  useEffect(() => {
    const eventSource = new EventSource("/api/sse?channel=costs");
    eventSource.addEventListener("cost_alert", (event) => {
      const alert = JSON.parse(event.data) as CostAlert;
      setAlerts((prev) => [{ ...alert, timestamp: new Date().toISOString() }, ...prev].slice(0, 50));
    });
    return () => eventSource.close();
  }, []);

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-5">
      <h3 className="text-sm font-medium text-gray-500 mb-3">Recent Alerts</h3>
      {alerts.length === 0 ? (
        <p className="text-sm text-gray-400">No recent alerts</p>
      ) : (
        <ul className="space-y-2 max-h-64 overflow-y-auto">
          {alerts.map((alert, i) => (
            <li key={`${alert.agentId}-${i}`} className="flex items-center gap-2 text-sm">
              <span className={`inline-block h-2 w-2 rounded-full ${
                alert.alertLevel === "exceeded" ? "bg-red-500" : "bg-yellow-500"
              }`} />
              <span className="font-medium">{alert.agentName}</span>
              <span className="text-gray-500">
                {alert.alertLevel === "exceeded" ? "Budget exceeded" : "Warning"} —{" "}
                {alert.budgetUtilization.toFixed(0)}% (${alert.costSpent.toFixed(2)}/${alert.costBudget.toFixed(2)})
              </span>
              <span className="ml-auto text-xs text-gray-400">
                {new Date(alert.timestamp).toLocaleTimeString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

**Step 8: Build the costs dashboard page**

`src/app/dashboard/costs/page.tsx`:
```tsx
import { requireAuth } from "@/lib/auth";
import { CostSummaryCards } from "@/components/cost-summary-cards";
import { BurnRateChart } from "@/components/burn-rate-chart";
import { CostTable } from "@/components/cost-table";
import { AlertLog } from "@/components/alert-log";

export default async function CostsPage() {
  const session = await requireAuth();
  const role = session.user.role;

  // Fetch initial data server-side
  const costsRes = await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/costs`, {
    headers: { cookie: "" }, // Pass auth cookie
  });
  const costsData = await costsRes.json();

  const timeSeriesRes = await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/costs/time-series`);
  const timeSeriesData = await timeSeriesRes.json();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Cost Dashboard</h1>

      {/* Summary cards — all roles */}
      <CostSummaryCards summary={costsData.summary} />

      {/* Burn rate chart — all roles */}
      <BurnRateChart initialData={timeSeriesData.series} />

      {/* Per-user table — Admin only */}
      {role === "ADMIN" && (
        <CostTable
          title="Cost by User"
          columns={["name", "totalCost", "agentCount", "avgCostPerAgent"]}
          data={[]} // Fetched from /api/costs/team
        />
      )}

      {/* Per-agent table — Admin + Owner */}
      {role !== "VIEWER" && (
        <CostTable
          title="Cost by Agent"
          columns={["agentName", "costSpent", "costBudget", "budgetUtilization", "status"]}
          data={costsData.agents}
        />
      )}

      {/* Alert log — Admin + Owner */}
      {role !== "VIEWER" && (
        <AlertLog initialAlerts={[]} />
      )}
    </div>
  );
}
```

**Step 9: Verify build passes**

```bash
pnpm build
```

Expected: Build succeeds.

**Step 10: Commit**

```bash
git add src/components/cost-summary-cards.tsx src/components/burn-rate-chart.tsx \
  src/components/cost-table.tsx src/components/threshold-config.tsx \
  src/components/alert-log.tsx \
  src/app/dashboard/costs/ src/components/sidebar.tsx package.json pnpm-lock.yaml
git commit -m "feat: add cost tracking dashboard page with recharts burn rate chart, alert log, and role-based views"
```

---

## Task 10: Agent Detail Page — Threshold Config + Enhanced Cost Card

**Files:**
- Modify: `src/app/dashboard/agents/[id]/page.tsx`

**Step 1: Replace static cost card with enhanced version**

Replace the "Cost Usage" card in the agent detail page:

```tsx
<div className="rounded-lg border border-gray-200 bg-white p-5">
  <p className="text-sm font-medium text-gray-500">Cost Usage</p>
  <p className="mt-1 text-lg font-semibold text-gray-900">
    ${spent.toFixed(2)} / ${budget.toFixed(2)}
  </p>
  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-100">
    <div
      className={`h-full rounded-full ${
        costPct >= Number(agent.costPauseThreshold) ? "bg-red-500" :
        costPct >= Number(agent.costWarningThreshold) ? "bg-yellow-500" :
        "bg-blue-500"
      }`}
      style={{ width: `${costPct}%` }}
    />
  </div>
  <ThresholdConfig
    agentId={agent.id}
    budget={budget}
    warningThreshold={Number(agent.costWarningThreshold)}
    pauseThreshold={Number(agent.costPauseThreshold)}
  />
</div>
```

**Step 2: Verify build**

```bash
pnpm build
```

Expected: PASS

**Step 3: Commit**

```bash
git add src/app/dashboard/agents/[id]/page.tsx
git commit -m "feat: enhance agent detail cost card with configurable thresholds"
```

---

## Task 11: Coverage + Final Verification

**Files:** None (verification only)

**Step 1: Run full test suite with coverage**

```bash
pnpm vitest run --coverage
```

Expected: All tests PASS, coverage meets `.coverage-thresholds.json` thresholds.

**Step 2: Run lint and typecheck**

```bash
pnpm lint && pnpm typecheck
```

Expected: No errors.

**Step 3: Run build**

```bash
pnpm build
```

Expected: Build succeeds.

**Step 4: Commit any remaining fixes**

---

## Task Dependency Graph

```
Task 1 (Schema) → Task 2 (Validation) → Task 5 (Service upgrade)
                                       → Task 3 (Auth helper)
                                       → Task 4 (Middleware)

Task 5 (Service) → Task 6 (Query methods) → Task 7 (API routes) → Task 9 (Dashboard UI)
Task 3 + 4 (Auth) → Task 7 (API routes)
Task 8 (PATCH update) — depends on Task 2
Task 9 (Dashboard) → Task 10 (Agent detail) → Task 11 (Verification)
```

### Parallelization Opportunities

- **Group A:** Tasks 2, 3, 4 (all depend on Task 1, independent of each other)
- **Group B:** Tasks 8, 5 (both depend on Task 2, independent)
- **Group C:** Task 9 dashboard components can be built while Task 7 API routes are in progress (mock data)
