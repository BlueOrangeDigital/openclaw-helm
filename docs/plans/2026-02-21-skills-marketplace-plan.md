# Skills Marketplace Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the hardcoded ABM BDR workflow with a database-driven skills system where admins create reusable stage templates and compose them into workflows via a list-based builder.

**Architecture:** A new `Skill` model stores reusable stage templates (tools, prompt, approval config). A `WorkflowSkill` join table links skills to workflow templates with ordering. A new `WorkflowDefinitionResolver` service converts the DB relations into `StageDefinition[]` — the existing `WorkflowEngine`, `ClaudeRuntime`, and `ToolProvider` remain unchanged.

**Tech Stack:** Next.js 16, Prisma/PostgreSQL, Zod, Vitest, React Testing Library

---

### Task 1: Add Prisma schema — SkillCategory enum + Skill model

**Files:**
- Modify: `prisma/schema.prisma`

**Step 1: Add SkillCategory enum and Skill model to schema**

Add after line 186 (`// Note: Skill model deferred to Tier 2`) in `prisma/schema.prisma`:

```prisma
enum SkillCategory {
  RESEARCH
  OUTREACH
  CONTENT
  CRM
  ANALYTICS
  MONITORING
  OTHER
}

model Skill {
  id                       String        @id @default(cuid())
  name                     String        @unique
  description              String
  category                 SkillCategory
  tools                    Json          @default("[]")
  promptTemplate           String        @map("prompt_template") @db.Text
  monitoringConfig         Json?         @map("monitoring_config")
  approvalDefault          Json?         @map("approval_default")
  estimatedDurationMinutes Int?          @map("estimated_duration_minutes")
  archived                 Boolean       @default(false)
  createdById              String        @map("created_by")
  createdAt                DateTime      @default(now()) @map("created_at")
  updatedAt                DateTime      @updatedAt @map("updated_at")

  createdBy      User            @relation("SkillCreatedBy", fields: [createdById], references: [id])
  workflowSkills WorkflowSkill[]
  rejectTargets  WorkflowSkill[] @relation("RejectToSkill")

  @@map("skills")
}
```

Also add to the `User` model (after `integrationCredentials` line):
```prisma
  createdSkills  Skill[] @relation("SkillCreatedBy")
```

**Step 2: Run generate and push**

Run: `pnpm prisma generate && pnpm prisma db push`
Expected: Success, no errors

**Step 3: Run existing tests to verify no regression**

Run: `pnpm vitest run`
Expected: All 480 tests pass

**Step 4: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat: add SkillCategory enum and Skill model to schema"
```

---

### Task 2: Add Prisma schema — WorkflowSkill join table + WorkflowTemplate relation

**Files:**
- Modify: `prisma/schema.prisma`

**Step 1: Add WorkflowSkill model**

Add after the Skill model:

```prisma
model WorkflowSkill {
  id                 String  @id @default(cuid())
  workflowTemplateId String  @map("workflow_template_id")
  skillId            String  @map("skill_id")
  position           Int
  approvalOverride   Json?   @map("approval_override")
  rejectToSkillId    String? @map("reject_to_skill_id")

  workflowTemplate WorkflowTemplate @relation(fields: [workflowTemplateId], references: [id], onDelete: Cascade)
  skill            Skill            @relation(fields: [skillId], references: [id])
  rejectToSkill    Skill?           @relation("RejectToSkill", fields: [rejectToSkillId], references: [id])

  @@unique([workflowTemplateId, position])
  @@map("workflow_skills")
}
```

Add to the `WorkflowTemplate` model (after the `personas` relation):
```prisma
  workflowSkills WorkflowSkill[]
```

Remove `toolDependencies` line from WorkflowTemplate:
```
  toolDependencies Json     @default("[]") @map("tool_dependencies")
```

**Step 2: Run generate and push**

Run: `pnpm prisma generate && pnpm prisma db push`
Expected: Success

**Step 3: Run existing tests**

Run: `pnpm vitest run`
Expected: All 480 tests pass

**Step 4: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat: add WorkflowSkill join table, remove toolDependencies"
```

---

### Task 3: Add Zod validation schemas for skills and workflows

**Files:**
- Modify: `src/lib/validation.ts`
- Modify: `src/lib/validation.test.ts`

**Step 1: Write failing tests**

Add to `src/lib/validation.test.ts`:

```typescript
describe("ApprovalConfigSchema", () => {
  it("accepts valid BINARY config", () => {
    const result = ApprovalConfigSchema.safeParse({
      type: "BINARY",
      approverRoles: ["ADMIN"],
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid approval type", () => {
    const result = ApprovalConfigSchema.safeParse({
      type: "INVALID",
      approverRoles: ["ADMIN"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects empty approverRoles", () => {
    const result = ApprovalConfigSchema.safeParse({
      type: "BINARY",
      approverRoles: [],
    });
    expect(result.success).toBe(false);
  });
});

describe("CreateSkillSchema", () => {
  const validSkill = {
    name: "ICP Research",
    description: "Research ideal customer profiles",
    category: "RESEARCH",
    tools: ["apollo.searchPeople", "web-research.search"],
    promptTemplate: "You are a research agent...",
  };

  it("accepts a valid skill", () => {
    const result = CreateSkillSchema.safeParse(validSkill);
    expect(result.success).toBe(true);
  });

  it("rejects name over 100 chars", () => {
    const result = CreateSkillSchema.safeParse({
      ...validSkill,
      name: "x".repeat(101),
    });
    expect(result.success).toBe(false);
  });

  it("rejects promptTemplate over 10000 chars", () => {
    const result = CreateSkillSchema.safeParse({
      ...validSkill,
      promptTemplate: "x".repeat(10001),
    });
    expect(result.success).toBe(false);
  });

  it("rejects more than 20 tools", () => {
    const result = CreateSkillSchema.safeParse({
      ...validSkill,
      tools: Array.from({ length: 21 }, (_, i) => `adapter.tool${i}`),
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid tool format (no dot)", () => {
    const result = CreateSkillSchema.safeParse({
      ...validSkill,
      tools: ["invalidtool"],
    });
    expect(result.success).toBe(false);
  });

  it("accepts optional approvalDefault", () => {
    const result = CreateSkillSchema.safeParse({
      ...validSkill,
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
    });
    expect(result.success).toBe(true);
  });

  it("accepts optional monitoringConfig string", () => {
    const result = CreateSkillSchema.safeParse({
      ...validSkill,
      monitoringConfig: "daily_metrics_check",
    });
    expect(result.success).toBe(true);
  });

  it("accepts optional monitoringConfig object", () => {
    const result = CreateSkillSchema.safeParse({
      ...validSkill,
      monitoringConfig: { intervalMinutes: 60, checkType: "metrics" },
    });
    expect(result.success).toBe(true);
  });
});

describe("CreateWorkflowSchema", () => {
  it("accepts valid workflow with skills", () => {
    const result = CreateWorkflowSchema.safeParse({
      name: "My Campaign",
      description: "A test workflow",
      skills: [
        { skillId: "skill_1" },
        { skillId: "skill_2", approvalOverride: { type: "BINARY", approverRoles: ["ADMIN"] } },
        { skillId: "skill_3", rejectToSkillId: "skill_1" },
      ],
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty skills array", () => {
    const result = CreateWorkflowSchema.safeParse({
      name: "My Campaign",
      skills: [],
    });
    expect(result.success).toBe(false);
  });

  it("rejects more than 30 skills", () => {
    const result = CreateWorkflowSchema.safeParse({
      name: "My Campaign",
      skills: Array.from({ length: 31 }, (_, i) => ({ skillId: `skill_${i}` })),
    });
    expect(result.success).toBe(false);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/lib/validation.test.ts`
Expected: FAIL — schemas not exported yet

**Step 3: Implement schemas in validation.ts**

Add to `src/lib/validation.ts`:

```typescript
// --- Skills Marketplace Schemas ---

export const SKILL_CATEGORIES = [
  "RESEARCH", "OUTREACH", "CONTENT", "CRM", "ANALYTICS", "MONITORING", "OTHER",
] as const;

export const SkillCategorySchema = z.enum(SKILL_CATEGORIES);

export const ApprovalConfigSchema = z.object({
  type: z.enum(["BINARY", "SELECTION", "COLLABORATIVE"]),
  approverRoles: z.array(z.enum(["ADMIN", "OWNER"])).min(1),
});
export type ApprovalConfig = z.infer<typeof ApprovalConfigSchema>;

const toolRefPattern = /^[a-z][\w-]*\.[a-zA-Z]\w*$/;

const MonitoringConfigSchema = z.union([
  z.string().min(1).max(100),
  z.object({
    intervalMinutes: z.number().int().positive(),
    checkType: z.string().min(1).max(100),
  }),
]);

export const CreateSkillSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().min(1).max(500),
  category: SkillCategorySchema,
  tools: z.array(z.string().regex(toolRefPattern, "Tool must be 'adapter.method' format")).min(1).max(20),
  promptTemplate: z.string().min(1).max(10000),
  monitoringConfig: MonitoringConfigSchema.optional(),
  approvalDefault: ApprovalConfigSchema.optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
});
export type CreateSkillInput = z.infer<typeof CreateSkillSchema>;

export const UpdateSkillSchema = CreateSkillSchema.partial();
export type UpdateSkillInput = z.infer<typeof UpdateSkillSchema>;

const WorkflowSkillEntrySchema = z.object({
  skillId: z.string().min(1),
  approvalOverride: ApprovalConfigSchema.optional(),
  rejectToSkillId: z.string().min(1).optional(),
});

export const CreateWorkflowSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  skills: z.array(WorkflowSkillEntrySchema).min(1).max(30),
});
export type CreateWorkflowInput = z.infer<typeof CreateWorkflowSchema>;

export const UpdateWorkflowSchema = CreateWorkflowSchema;
export type UpdateWorkflowInput = z.infer<typeof UpdateWorkflowSchema>;
```

**Note on tool validation:** The Zod regex validates `adapter.method` format only. Runtime validation against `MCPRegistry.listAvailable()` is performed in the API route (Task 6), not in the schema — this allows the schema to be used in contexts where the registry is unavailable (e.g., client-side pre-validation).

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/lib/validation.test.ts`
Expected: All pass (existing 33 + new tests)

**Step 5: Commit**

```bash
git add src/lib/validation.ts src/lib/validation.test.ts
git commit -m "feat: add Zod validation schemas for skills and workflows"
```

---

### Task 4: Build WorkflowDefinitionResolver service

**Files:**
- Create: `src/server/services/workflow-definition-resolver.ts`
- Create: `src/server/services/workflow-definition-resolver.test.ts`

**Step 1: Write failing tests**

Create `src/server/services/workflow-definition-resolver.test.ts`:

```typescript
import { describe, it, expect, vi } from "vitest";
import { WorkflowDefinitionResolver } from "./workflow-definition-resolver";
import type { PrismaClient } from "@prisma/client";
import type { StageDefinition } from "@/types/workflow";

function createMockPrisma(workflowSkills: unknown[] = []) {
  return {
    workflowSkill: {
      findMany: vi.fn().mockResolvedValue(workflowSkills),
    },
  } as unknown as PrismaClient;
}

function makeSkill(overrides: Record<string, unknown> = {}) {
  return {
    id: "skill_1",
    name: "research",
    description: "Research phase",
    tools: ["web-research.search"],
    promptTemplate: "You are a research agent",
    monitoringConfig: null,
    approvalDefault: null,
    ...overrides,
  };
}

function makeWorkflowSkill(overrides: Record<string, unknown> = {}) {
  return {
    id: "ws_1",
    workflowTemplateId: "wt_1",
    skillId: "skill_1",
    position: 0,
    approvalOverride: null,
    rejectToSkillId: null,
    skill: makeSkill(),
    rejectToSkill: null,
    ...overrides,
  };
}

describe("WorkflowDefinitionResolver", () => {
  it("resolves a single skill to a StageDefinition", async () => {
    const ws = makeWorkflowSkill();
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages).toHaveLength(1);
    expect(stages[0]).toEqual({
      name: "research",
      description: "Research phase",
      tools: ["web-research.search"],
      promptTemplate: "You are a research agent",
      transitions: { onComplete: null, onReject: "research" },
    });
  });

  it("resolves multiple skills with correct transitions", async () => {
    const skill1 = makeSkill({ id: "s1", name: "research", description: "Research" });
    const skill2 = makeSkill({ id: "s2", name: "review", description: "Review" });
    const skill3 = makeSkill({ id: "s3", name: "publish", description: "Publish" });

    const workflowSkills = [
      makeWorkflowSkill({ position: 0, skillId: "s1", skill: skill1 }),
      makeWorkflowSkill({ position: 1, skillId: "s2", skill: skill2 }),
      makeWorkflowSkill({ position: 2, skillId: "s3", skill: skill3 }),
    ];
    const prisma = createMockPrisma(workflowSkills);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages).toHaveLength(3);
    expect(stages[0].transitions).toEqual({ onComplete: "review", onReject: "research" });
    expect(stages[1].transitions).toEqual({ onComplete: "publish", onReject: "review" });
    expect(stages[2].transitions).toEqual({ onComplete: null, onReject: "publish" });
  });

  it("uses approvalOverride when present", async () => {
    const skill = makeSkill({
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
    });
    const ws = makeWorkflowSkill({
      skill,
      approvalOverride: { type: "COLLABORATIVE", approverRoles: ["ADMIN"] },
    });
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[0].approvalGate).toEqual({
      type: "COLLABORATIVE",
      approverRoles: ["ADMIN"],
    });
  });

  it("falls back to skill approvalDefault when no override", async () => {
    const skill = makeSkill({
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
    });
    const ws = makeWorkflowSkill({ skill, approvalOverride: null });
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[0].approvalGate).toEqual({
      type: "BINARY",
      approverRoles: ["OWNER"],
    });
  });

  it("omits approvalGate when neither override nor default", async () => {
    const ws = makeWorkflowSkill();
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[0].approvalGate).toBeUndefined();
  });

  it("uses rejectToSkillId to set onReject transition", async () => {
    const skill1 = makeSkill({ id: "s1", name: "create" });
    const skill2 = makeSkill({ id: "s2", name: "deploy" });

    const workflowSkills = [
      makeWorkflowSkill({ position: 0, skillId: "s1", skill: skill1 }),
      makeWorkflowSkill({
        position: 1,
        skillId: "s2",
        skill: skill2,
        rejectToSkillId: "s1",
        rejectToSkill: skill1,
      }),
    ];
    const prisma = createMockPrisma(workflowSkills);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[1].transitions.onReject).toBe("create");
  });

  it("includes monitoringHook from skill monitoringConfig", async () => {
    const skill = makeSkill({ monitoringConfig: "daily_metrics_check" });
    const ws = makeWorkflowSkill({ skill });
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[0].monitoringHook).toBe("daily_metrics_check");
  });

  it("returns empty array for workflow with no skills", async () => {
    const prisma = createMockPrisma([]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages).toEqual([]);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/server/services/workflow-definition-resolver.test.ts`
Expected: FAIL — module not found

**Step 3: Implement the resolver**

Create `src/server/services/workflow-definition-resolver.ts`:

```typescript
import type { PrismaClient } from "@prisma/client";
import type { StageDefinition } from "@/types/workflow";

export class WorkflowDefinitionResolver {
  constructor(private readonly prisma: PrismaClient) {}

  async resolve(workflowTemplateId: string): Promise<StageDefinition[]> {
    const workflowSkills = await this.prisma.workflowSkill.findMany({
      where: { workflowTemplateId },
      orderBy: { position: "asc" },
      include: {
        skill: true,
        rejectToSkill: true,
      },
    });

    return workflowSkills.map((ws, index) => {
      const nextWs = workflowSkills[index + 1];
      const approvalGate = ws.approvalOverride ?? ws.skill.approvalDefault;

      const stage: StageDefinition = {
        name: ws.skill.name,
        description: ws.skill.description,
        tools: ws.skill.tools as string[],
        promptTemplate: ws.skill.promptTemplate,
        transitions: {
          onComplete: nextWs?.skill.name ?? null,
          onReject: ws.rejectToSkill?.name ?? ws.skill.name,
        },
      };

      if (approvalGate) {
        stage.approvalGate = approvalGate as StageDefinition["approvalGate"];
      }

      if (ws.skill.monitoringConfig) {
        stage.monitoringHook = ws.skill.monitoringConfig as StageDefinition["monitoringHook"];
      }

      return stage;
    });
  }
}
```

**Step 4: Add `promptTemplate` to StageDefinition**

Modify `src/types/workflow.ts` — add optional `promptTemplate` field to `StageDefinition`:

```typescript
export interface StageDefinition {
  name: string;
  description: string;
  tools: string[];
  promptTemplate?: string;  // <-- add this line
  approvalGate?: {
    // ... rest unchanged
```

**Step 5: Run tests to verify they pass**

Run: `pnpm vitest run src/server/services/workflow-definition-resolver.test.ts`
Expected: All pass

**Step 6: Run full test suite**

Run: `pnpm vitest run`
Expected: All tests pass (no regression from StageDefinition change — field is optional)

**Step 7: Commit**

```bash
git add src/server/services/workflow-definition-resolver.ts src/server/services/workflow-definition-resolver.test.ts src/types/workflow.ts
git commit -m "feat: add WorkflowDefinitionResolver service"
```

---

### Task 5: Add middleware auth protection for /api/skills and /api/workflows

**Files:**
- Modify: `src/middleware.ts`
- Modify: `src/middleware.test.ts`

**Step 1: Write failing tests**

Add to `src/middleware.test.ts`:

```typescript
describe("/api/skills routes", () => {
  it("returns 401 for unauthenticated /api/skills", () => {
    const req = createMockRequest("/api/skills", false);
    mw(req);
    expect(NextResponse.json).toHaveBeenCalledWith(
      { error: "Unauthorized" },
      { status: 401 },
    );
  });

  it("allows authenticated access to /api/skills", () => {
    const req = createMockRequest("/api/skills", true);
    mw(req);
    expect(NextResponse.next).toHaveBeenCalled();
    expect(NextResponse.json).not.toHaveBeenCalled();
  });
});

describe("/api/workflows routes", () => {
  it("returns 401 for unauthenticated /api/workflows", () => {
    const req = createMockRequest("/api/workflows", false);
    mw(req);
    expect(NextResponse.json).toHaveBeenCalledWith(
      { error: "Unauthorized" },
      { status: 401 },
    );
  });

  it("allows authenticated access to /api/workflows", () => {
    const req = createMockRequest("/api/workflows", true);
    mw(req);
    expect(NextResponse.next).toHaveBeenCalled();
    expect(NextResponse.json).not.toHaveBeenCalled();
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/middleware.test.ts`
Expected: FAIL — /api/skills and /api/workflows not protected yet

**Step 3: Add protection to middleware.ts**

Add after the `/api/integrations` block in `src/middleware.ts`:

```typescript
  // Protect /api/skills/* routes
  if (pathname.startsWith("/api/skills")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Protect /api/workflows/* routes
  if (pathname.startsWith("/api/workflows")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
```

**Step 4: Run tests**

Run: `pnpm vitest run src/middleware.test.ts`
Expected: All pass

**Step 5: Commit**

```bash
git add src/middleware.ts src/middleware.test.ts
git commit -m "security: add middleware auth for /api/skills and /api/workflows"
```

---

### Task 6: Build Skills CRUD API routes

**Files:**
- Create: `src/app/api/skills/route.ts`
- Create: `src/app/api/skills/route.test.ts`
- Create: `src/app/api/skills/[id]/route.ts`
- Create: `src/app/api/skills/[id]/route.test.ts`

**Step 1: Write failing tests for GET/POST /api/skills**

Create `src/app/api/skills/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    skill: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
    auditLog: { create: vi.fn() },
  },
}));

import { GET, POST } from "./route";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { NextRequest } from "next/server";

describe("GET /api/skills", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns skills list for authenticated user", async () => {
    const skills = [
      { id: "s1", name: "Research", description: "Research things", category: "RESEARCH", tools: ["web-research.search"], archived: false, createdAt: new Date(), updatedAt: new Date() },
    ];
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "VIEWER" } } as never);
    vi.mocked(prisma.skill.findMany).mockResolvedValue(skills as never);
    vi.mocked(prisma.skill.count).mockResolvedValue(1);

    const req = new NextRequest("http://localhost:3000/api/skills");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.total).toBe(1);
    // Non-admin should not see promptTemplate
    expect(body.data[0].promptTemplate).toBeUndefined();
  });

  it("returns promptTemplate for admin users", async () => {
    const skills = [
      { id: "s1", name: "Research", promptTemplate: "You are a researcher", category: "RESEARCH", tools: [], archived: false },
    ];
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findMany).mockResolvedValue(skills as never);
    vi.mocked(prisma.skill.count).mockResolvedValue(1);

    const req = new NextRequest("http://localhost:3000/api/skills");
    const res = await GET(req);
    const body = await res.json();

    expect(body.data[0].promptTemplate).toBe("You are a researcher");
  });

  it("filters by category", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findMany).mockResolvedValue([]);
    vi.mocked(prisma.skill.count).mockResolvedValue(0);

    const req = new NextRequest("http://localhost:3000/api/skills?category=RESEARCH");
    await GET(req);

    expect(prisma.skill.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ category: "RESEARCH" }),
      }),
    );
  });
});

describe("POST /api/skills", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a skill for admin", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    const created = { id: "s1", name: "Research", category: "RESEARCH", tools: ["web-research.search"], promptTemplate: "prompt", description: "desc" };
    vi.mocked(prisma.skill.create).mockResolvedValue(created as never);

    const req = new NextRequest("http://localhost:3000/api/skills", {
      method: "POST",
      body: JSON.stringify({
        name: "Research",
        description: "desc",
        category: "RESEARCH",
        tools: ["web-research.search"],
        promptTemplate: "prompt",
      }),
    });
    const res = await POST(req);

    expect(res.status).toBe(201);
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it("rejects invalid input with 400", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);

    const req = new NextRequest("http://localhost:3000/api/skills", {
      method: "POST",
      body: JSON.stringify({ name: "" }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/skills/route.test.ts`
Expected: FAIL

**Step 3: Implement GET/POST /api/skills**

Create `src/app/api/skills/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreateSkillSchema, SkillCategorySchema } from "@/lib/validation";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";

const MAX_SKILLS = 100;

/** Validate tool references against MCPRegistry at runtime.
 *  Checks BOTH that the adapter exists AND the method exists on that adapter. */
function validateToolsAgainstRegistry(tools: string[]): string[] {
  const registry = createDefaultRegistry();
  const adapterNames = registry.listAvailable();
  const invalid: string[] = [];
  for (const tool of tools) {
    const dotIndex = tool.indexOf(".");
    const adapterName = tool.substring(0, dotIndex);
    const methodName = tool.substring(dotIndex + 1);
    if (!adapterNames.includes(adapterName)) {
      invalid.push(tool);
      continue;
    }
    const adapter = registry.getAdapter(adapterName);
    const adapterTools = adapter.getAvailableTools();
    if (!adapterTools.some((t) => t.name === methodName)) {
      invalid.push(tool);
    }
  }
  return invalid;
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireAuth();
    const isAdmin = session.user.role === "ADMIN";

    const categoryParam = request.nextUrl.searchParams.get("category");
    const where: Record<string, unknown> = { archived: false };
    if (categoryParam) {
      const parsed = SkillCategorySchema.safeParse(categoryParam);
      if (parsed.success) {
        where.category = parsed.data;
      }
    }

    const select: Record<string, boolean> = {
      id: true,
      name: true,
      description: true,
      category: true,
      tools: true,
      monitoringConfig: true,
      approvalDefault: true,
      estimatedDurationMinutes: true,
      archived: true,
      createdById: true,
      createdAt: true,
      updatedAt: true,
    };
    if (isAdmin) {
      select.promptTemplate = true;
    }

    const [data, total] = await Promise.all([
      prisma.skill.findMany({ where, select, orderBy: { createdAt: "desc" } }),
      prisma.skill.count({ where }),
    ]);

    return NextResponse.json({ data, total });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireRole("ADMIN");
    const body = await request.json();
    const parsed = CreateSkillSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Enforce 100-skill global cap
    const skillCount = await prisma.skill.count({ where: { archived: false } });
    if (skillCount >= MAX_SKILLS) {
      return NextResponse.json(
        { error: `Maximum of ${MAX_SKILLS} skills reached. Archive unused skills first.` },
        { status: 409 },
      );
    }

    // Validate tool references against MCPRegistry
    const invalidTools = validateToolsAgainstRegistry(parsed.data.tools);
    if (invalidTools.length > 0) {
      return NextResponse.json(
        { error: "Invalid tool references", invalidTools },
        { status: 400 },
      );
    }

    const skill = await prisma.skill.create({
      data: {
        ...parsed.data,
        createdById: session.user.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: session.user.id,
        action: "SKILL_CREATED",
        resourceType: "Skill",
        resourceId: skill.id,
        details: { name: skill.name, tools: skill.tools },
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json(skill, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Additional tests for MCPRegistry validation and skill cap** (add to `route.test.ts`):

```typescript
vi.mock("@/server/integrations/registry-setup", () => ({
  createDefaultRegistry: () => ({
    listAvailable: () => ["web-research", "apollo", "slack"],
    getAdapter: (name: string) => ({
      getAvailableTools: () =>
        name === "web-research"
          ? [{ name: "search", description: "Search" }]
          : name === "apollo"
            ? [{ name: "searchPeople", description: "Search people" }]
            : [{ name: "postMessage", description: "Post message" }],
    }),
  }),
}));

it("rejects tools with nonexistent adapter", async () => {
  vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);

  const req = new NextRequest("http://localhost:3000/api/skills", {
    method: "POST",
    body: JSON.stringify({
      name: "Bad Skill",
      description: "desc",
      category: "RESEARCH",
      tools: ["nonexistent.method"],
      promptTemplate: "prompt",
    }),
  });
  const res = await POST(req);

  expect(res.status).toBe(400);
  const body = await res.json();
  expect(body.invalidTools).toContain("nonexistent.method");
});

it("rejects tools with nonexistent method on valid adapter", async () => {
  vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);

  const req = new NextRequest("http://localhost:3000/api/skills", {
    method: "POST",
    body: JSON.stringify({
      name: "Bad Method Skill",
      description: "desc",
      category: "RESEARCH",
      tools: ["slack.nonexistentMethod"],
      promptTemplate: "prompt",
    }),
  });
  const res = await POST(req);

  expect(res.status).toBe(400);
  const body = await res.json();
  expect(body.invalidTools).toContain("slack.nonexistentMethod");
});

it("rejects skill creation when 100-skill cap reached", async () => {
  vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
  vi.mocked(prisma.skill.count).mockResolvedValue(100);

  const req = new NextRequest("http://localhost:3000/api/skills", {
    method: "POST",
    body: JSON.stringify({
      name: "101st Skill",
      description: "desc",
      category: "RESEARCH",
      tools: ["web-research.search"],
      promptTemplate: "prompt",
    }),
  });
  const res = await POST(req);

  expect(res.status).toBe(409);
});
```

**Step 4: Run tests**

Run: `pnpm vitest run src/app/api/skills/route.test.ts`
Expected: All pass

**Step 5: Write tests and implement GET/PUT/DELETE /api/skills/[id]**

Create `src/app/api/skills/[id]/route.test.ts` and `src/app/api/skills/[id]/route.ts` following the same pattern. Key behaviors:

- `GET /api/skills/[id]` — returns skill detail. Admin sees `promptTemplate`, non-admin doesn't. 404 if not found or archived.
- `PUT /api/skills/[id]` — admin-only. Validates with `UpdateSkillSchema`. Rejects if skill has active agents (check via `workflowSkills → workflowTemplate → agentInstances` where state is `RUNNING` or `BLOCKED`). Audit logs the change.
- `DELETE /api/skills/[id]` — admin-only. Returns 409 if referenced by any workflow. Sets `archived: true` (soft delete). Audit logs.

**Step 6: Run full test suite**

Run: `pnpm vitest run`
Expected: All pass

**Step 7: Commit**

```bash
git add src/app/api/skills/
git commit -m "feat: add Skills CRUD API routes with audit logging"
```

---

### Task 6b: Add adapter tools API endpoint

**Files:**
- Create: `src/app/api/tools/route.ts`
- Create: `src/app/api/tools/route.test.ts`

This endpoint provides the list of available tools from the MCPRegistry for the SkillForm multi-select.

**Step 1: Write failing tests**

Create `src/app/api/tools/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(),
}));

vi.mock("@/server/integrations/registry-setup", () => ({
  createDefaultRegistry: () => ({
    listAvailable: () => ["slack", "apollo", "web-research"],
    getAdapter: (name: string) => ({
      getAvailableTools: () =>
        name === "slack"
          ? [{ name: "postMessage", description: "Post a message" }]
          : name === "apollo"
            ? [{ name: "searchPeople", description: "Search people" }]
            : [{ name: "search", description: "Web search" }],
    }),
  }),
}));

import { GET } from "./route";
import { requireRole } from "@/lib/auth";
import { NextRequest } from "next/server";

describe("GET /api/tools", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns available tools for admin", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);

    const req = new NextRequest("http://localhost:3000/api/tools");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.tools).toContainEqual({ ref: "slack.postMessage", description: "Post a message", adapter: "slack" });
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/tools/route.test.ts`
Expected: FAIL — module not found

**Step 3: Implement GET /api/tools**

Create `src/app/api/tools/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";

export async function GET(_request: NextRequest) {
  try {
    await requireRole("ADMIN");
    const registry = createDefaultRegistry();
    const adapterNames = registry.listAvailable();

    const tools = adapterNames.flatMap((adapterName) => {
      const adapter = registry.getAdapter(adapterName);
      return adapter.getAvailableTools().map((tool) => ({
        ref: `${adapterName}.${tool.name}`,
        description: tool.description,
        adapter: adapterName,
      }));
    });

    return NextResponse.json({ tools });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/tools/route.test.ts`
Expected: All pass

**Step 5: Add middleware auth protection for /api/tools**

Add to `src/middleware.ts` (after the /api/skills block):

```typescript
  if (pathname.startsWith("/api/tools")) {
    if (!req.auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
```

Add corresponding tests to `src/middleware.test.ts`.

**Step 6: Run full test suite**

Run: `pnpm vitest run`
Expected: All pass

**Step 7: Commit**

```bash
git add src/app/api/tools/ src/middleware.ts src/middleware.test.ts
git commit -m "feat: add GET /api/tools endpoint for adapter tool discovery"
```

---

### Task 7: Build Workflows API routes

**Files:**
- Create: `src/app/api/workflows/route.ts`
- Create: `src/app/api/workflows/route.test.ts`
- Create: `src/app/api/workflows/[id]/route.ts`
- Create: `src/app/api/workflows/[id]/route.test.ts`

**Step 1: Write failing tests for GET/POST /api/workflows**

Create `src/app/api/workflows/route.test.ts` with mocks for prisma, auth, and WorkflowDefinitionResolver. Test:

- `GET /api/workflows` returns `{ data, total }` with skill count per workflow
- `POST /api/workflows` creates WorkflowTemplate + WorkflowSkill records in a transaction
- `POST` validates all skillIds exist (returns 400 if not)
- `POST` validates rejectToSkillId references a skill in the same workflow (returns 400 if not)
- `POST` rejects with 400 for invalid input
- `POST` creates audit log entry

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/workflows/route.test.ts`
Expected: FAIL — module not found

**Step 3: Implement GET/POST /api/workflows**

Key behaviors:

- `GET /api/workflows` — list workflow templates with skill count. Returns `{ data, total }`.
- `POST /api/workflows` — admin-only. Accepts `CreateWorkflowSchema`. Creates WorkflowTemplate + WorkflowSkill records in a transaction. Validates all skillIds exist. Validates rejectToSkillId references a skill in the same workflow. Does **NOT** snapshot `stageDefinitions` here — snapshotting happens at agent launch (Task 7b). Audit logs.

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/api/workflows/route.test.ts`
Expected: All pass

**Step 5: Write failing tests for GET/PUT /api/workflows/[id]**

Create `src/app/api/workflows/[id]/route.test.ts`. Test:

- `GET /api/workflows/[id]` returns workflow with skills in order (include workflowSkills with skill relation)
- `PUT /api/workflows/[id]` replaces WorkflowSkill records (delete all + create new in transaction)
- `PUT` rejects if any agent instance is RUNNING/BLOCKED on this workflow (409)
- `PUT` creates audit log entry

**Step 6: Run tests to verify they fail**

Run: `pnpm vitest run src/app/api/workflows/[id]/route.test.ts`
Expected: FAIL

**Step 7: Implement GET/PUT /api/workflows/[id]**

- `GET /api/workflows/[id]` — returns workflow with skills in order (include workflowSkills with skill relation).
- `PUT /api/workflows/[id]` — admin-only. Rejects if any agent instance is RUNNING/BLOCKED on this workflow. Replaces WorkflowSkill records (delete all + create new in transaction). Does **NOT** re-snapshot — snapshot is at agent launch. Audit logs.

**Step 8: Run full test suite**

Run: `pnpm vitest run`
Expected: All pass

**Step 9: Commit**

```bash
git add src/app/api/workflows/
git commit -m "feat: add Workflows CRUD API routes with skill composition"
```

---

### Task 7b: Add snapshot-on-launch to AgentInstance creation

**Files:**
- Modify: `src/server/services/workflow-engine.ts` (or wherever AgentInstance is created)
- Add test: `src/server/services/workflow-engine.test.ts`

**Step 1: Write failing test**

Test that when an AgentInstance is created (via the workflow engine or API), the `WorkflowDefinitionResolver` is called and the resolved `StageDefinition[]` is written to the AgentInstance's `stageDefinitions` column (or the WorkflowTemplate's `stageDefinitions` is updated as a snapshot cache).

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/server/services/workflow-engine.test.ts`
Expected: FAIL

**Step 3: Implement snapshot-on-launch**

In the AgentInstance creation flow:
1. Import `WorkflowDefinitionResolver`
2. Before creating the AgentInstance, call `resolver.resolve(workflowTemplateId)`
3. Store the resolved `StageDefinition[]` in the AgentInstance's existing `stageDefinitions` JSON field (or write to WorkflowTemplate's `stageDefinitions` as snapshot cache)

This ensures editing a Skill after launch does not affect running agents.

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/server/services/workflow-engine.test.ts`
Expected: All pass

**Step 5: Commit**

```bash
git add src/server/services/workflow-engine.ts src/server/services/workflow-engine.test.ts
git commit -m "feat: snapshot resolved stages on AgentInstance launch"
```

---

### Task 8: Migrate seed script to create Skills + WorkflowSkills

**Files:**
- Modify: `prisma/seed.ts`

**Step 1: Rewrite seed script**

Replace the ABM BDR seeding logic in `prisma/seed.ts`. The seed should:

1. Upsert system user (keep existing)
2. Upsert admin user (keep existing)
3. Create 8 Skill records — one per ABM BDR stage, using exact tool lists, descriptions, approval configs, and monitoring config from the hardcoded `ABM_BDR_WORKFLOW`
4. Create a WorkflowTemplate
5. Create 8 WorkflowSkill records linking skills to the template in order
6. Set `rejectToSkillId` for non-linear reject transitions:
   - `landing_page_deploy` rejects to `asset_creation`
   - `campaign_launch` rejects to `sequence_copy`
7. Run the resolver to snapshot `stageDefinitions` on the template

**Step 2: Run the seed**

Run: `pnpm prisma db seed`
Expected: Success

**Step 3: Commit**

```bash
git add prisma/seed.ts
git commit -m "feat: migrate ABM BDR seed to skills-based workflow"
```

---

### Task 9: Add integration test for resolver equivalence

**Files:**
- Create: `src/tests/integration/skills-resolver.integration.test.ts`

**Step 1: Write integration test**

The test should verify that the seeded ABM BDR workflow, when resolved through `WorkflowDefinitionResolver`, produces `StageDefinition[]` equivalent to the original hardcoded `ABM_BDR_WORKFLOW.stages` (with the addition of `promptTemplate` on each stage).

Compare: stage names, tools arrays, approval gates, transitions, monitoring hooks.

**Step 2: Run test**

Run: `pnpm vitest run src/tests/integration/skills-resolver.integration.test.ts`
Expected: Pass

**Step 3: Commit**

```bash
git add src/tests/integration/skills-resolver.integration.test.ts
git commit -m "test: add integration test for skills resolver equivalence"
```

---

### Task 10: Delete hardcoded ABM BDR definition

**Files:**
- Delete: `src/server/workflows/abm-bdr/definition.ts`
- Delete: `src/server/workflows/abm-bdr/definition.test.ts`
- Modify: `prisma/seed.ts` (remove import of ABM_BDR_WORKFLOW if still referenced)

**Step 1: Delete files**

```bash
rm src/server/workflows/abm-bdr/definition.ts src/server/workflows/abm-bdr/definition.test.ts
rmdir src/server/workflows/abm-bdr src/server/workflows
```

**Step 2: Update seed.ts if it imports from definition.ts**

The seed should now use inline data (from Task 8) rather than importing `ABM_BDR_WORKFLOW`.

**Step 3: Run full test suite**

Run: `pnpm vitest run`
Expected: All pass (minus the 9 deleted definition tests, plus new tests)

**Step 4: Commit**

```bash
git add -A
git commit -m "refactor: remove hardcoded ABM BDR definition (now skills-based)"
```

---

### Task 11: Build Skills Catalog page

**Files:**
- Create: `src/app/dashboard/skills/page.tsx`
- Create: `src/app/dashboard/skills/page.test.tsx`
- Create: `src/components/skill-card.tsx`
- Create: `src/components/skill-card.test.tsx`

**Step 1: Write SkillCard component tests**

Create `src/components/skill-card.test.tsx` with `// @vitest-environment jsdom`:

Test that:
- Renders skill name, description, category badge
- Shows tool count
- Admin sees Edit/Archive buttons
- Non-admin does not see Edit/Archive buttons
- Clicking card navigates or shows detail

**Step 2: Implement SkillCard component**

Create `src/components/skill-card.tsx` as a `"use client"` component:
- Props: skill data + isAdmin boolean
- Category badge with color mapping
- Tool count display
- Conditional admin actions

**Step 3: Write Skills page tests**

Create `src/app/dashboard/skills/page.test.tsx` with `// @vitest-environment jsdom`:
- Mocks fetch to /api/skills
- Verifies skill cards render
- Verifies category filter dropdown
- Verifies "Create Skill" button for admins

**Step 4: Implement Skills page**

Create `src/app/dashboard/skills/page.tsx` as a server component:
- Fetch skills from DB (same pattern as integrations page)
- Render grid of SkillCard components
- Category filter dropdown
- Admin: "Create Skill" link to `/dashboard/skills/new`

**Step 5: Run tests**

Run: `pnpm vitest run src/components/skill-card.test.tsx src/app/dashboard/skills/page.test.tsx`
Expected: All pass

**Step 6: Commit**

```bash
git add src/components/skill-card.tsx src/components/skill-card.test.tsx src/app/dashboard/skills/
git commit -m "feat: add Skills catalog page with SkillCard component"
```

---

### Task 12: Build Skill create/edit form

**Files:**
- Create: `src/app/dashboard/skills/new/page.tsx`
- Create: `src/components/skill-form.tsx`
- Create: `src/components/skill-form.test.tsx`

**Step 1: Write SkillForm tests**

Create `src/components/skill-form.test.tsx` with `// @vitest-environment jsdom`:

Test that:
- Renders all form fields (name, description, category, tools, prompt, approval config)
- Validates required fields on submit
- Submits to POST /api/skills for new skills
- Submits to PUT /api/skills/[id] for editing
- Shows character count for prompt template
- Tools multi-select shows available tools

**Step 2: Implement SkillForm**

Create `src/components/skill-form.tsx` as a `"use client"` component:
- Name input, description textarea, category select
- Tools multi-select (hardcoded from INTEGRATION_NAMES + known methods, or fetched)
- Prompt template textarea with char count (/10000)
- Approval config: type dropdown + role checkboxes (optional section)
- Monitoring config: optional text input or structured fields
- Submit button with loading state

**Step 3: Create new skill page**

Create `src/app/dashboard/skills/new/page.tsx` wrapping SkillForm. Fetches available tools from `GET /api/tools`.

**Step 4: Create edit skill page**

Create `src/app/dashboard/skills/[id]/edit/page.tsx`:
- Server component that fetches skill detail from DB by ID
- Fetches available tools from `GET /api/tools`
- Passes both as props to SkillForm in edit mode

Create `src/app/dashboard/skills/[id]/edit/page.test.tsx`:
- Tests that edit form is pre-populated with skill data
- Tests that form submits PUT to `/api/skills/[id]`

**Step 5: Run tests**

Run: `pnpm vitest run src/components/skill-form.test.tsx src/app/dashboard/skills/`
Expected: All pass

**Step 6: Commit**

```bash
git add src/components/skill-form.tsx src/components/skill-form.test.tsx src/app/dashboard/skills/
git commit -m "feat: add Skill create/edit form and edit page"
```

---

### Task 13: Build Workflow list page

**Files:**
- Create: `src/app/dashboard/workflows/page.tsx`
- Create: `src/app/dashboard/workflows/page.test.tsx`

**Step 1: Write failing tests**

Create `src/app/dashboard/workflows/page.test.tsx` with `// @vitest-environment jsdom`:

Test that:
- Renders workflow table with name, skill count, version, creator
- Admin sees "Create Workflow" button
- Empty state when no workflows
- Each row links to workflow detail/edit

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/app/dashboard/workflows/page.test.tsx`
Expected: FAIL — module not found

**Step 3: Implement page**

Server component fetching from DB. Table layout with columns: Name, Skills, Version, Created By.

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/app/dashboard/workflows/page.test.tsx`
Expected: All pass

**Step 5: Commit**

```bash
git add src/app/dashboard/workflows/
git commit -m "feat: add Workflow list page"
```

---

### Task 14: Build Workflow builder page (new + edit)

**Files:**
- Create: `src/app/dashboard/workflows/new/page.tsx`
- Create: `src/app/dashboard/workflows/[id]/edit/page.tsx`
- Create: `src/app/dashboard/workflows/[id]/edit/page.test.tsx`
- Create: `src/components/workflow-builder.tsx`
- Create: `src/components/workflow-builder.test.tsx`

**Step 1: Write WorkflowBuilder tests**

Create `src/components/workflow-builder.test.tsx` with `// @vitest-environment jsdom`:

Test that:
- Left panel shows available skills from catalog
- Clicking a skill adds it to the pipeline (right panel)
- Up/down buttons reorder skills
- Remove button removes a skill from pipeline
- Save button POSTs to /api/workflows
- Empty pipeline shows validation message on save attempt
- Per-skill approval override is expandable

**Step 2: Implement WorkflowBuilder**

Create `src/components/workflow-builder.tsx` as a `"use client"` component:
- Props: `availableSkills`, optional `existingWorkflow` for edit mode
- State: `pipelineSkills` (ordered array), `name`, `description`
- Left panel: skill list with search/filter, click to add
- Right panel: ordered pipeline with up/down/remove buttons per item
- Each pipeline item expandable for approval override config
- Save handler: construct `CreateWorkflowSchema` payload, POST/PUT

**Step 3: Create new workflow page**

Create `src/app/dashboard/workflows/new/page.tsx`:
- Server component that fetches skills
- Passes to WorkflowBuilder client component

**Step 4: Create edit workflow page**

Create `src/app/dashboard/workflows/[id]/edit/page.tsx`:
- Server component that fetches existing workflow (with WorkflowSkills in order) + all available skills
- Passes both as props to WorkflowBuilder in edit mode (sets `existingWorkflow`)
- WorkflowBuilder pre-populates the pipeline from the existing workflow's skills

Create `src/app/dashboard/workflows/[id]/edit/page.test.tsx`:
- Tests that builder loads with existing pipeline pre-populated
- Tests that save submits PUT to `/api/workflows/[id]`

**Step 5: Run tests**

Run: `pnpm vitest run src/components/workflow-builder.test.tsx src/app/dashboard/workflows/`
Expected: All pass

**Step 6: Commit**

```bash
git add src/components/workflow-builder.tsx src/components/workflow-builder.test.tsx src/app/dashboard/workflows/
git commit -m "feat: add Workflow builder with skill composition (new + edit)"
```

---

### Task 15: Add sidebar navigation links

**Files:**
- Modify: `src/components/sidebar.tsx`

**Step 1: Add Skills and Workflows links to the sidebar**

Add navigation links for `/dashboard/skills` and `/dashboard/workflows` to the existing sidebar component, following the pattern of existing links.

**Step 2: Run full test suite**

Run: `pnpm vitest run`
Expected: All pass

**Step 3: Commit**

```bash
git add src/components/sidebar.tsx
git commit -m "feat: add Skills and Workflows nav links to sidebar"
```

---

### Task 16: Final verification

**Step 1: Run full test suite**

Run: `pnpm vitest run`
Expected: All pass

**Step 2: TypeScript check**

Run: `pnpm tsc --noEmit`
Expected: Clean

**Step 3: Lint**

Run: `pnpm eslint .`
Expected: No new errors from our changes

**Step 4: Verify seed works**

Run: `pnpm prisma db push && pnpm prisma db seed`
Expected: Success

**Step 5: Manual smoke test**

1. Start dev server: `pnpm dev`
2. Navigate to `/dashboard/skills` — should show 8 seeded skills
3. Navigate to `/dashboard/workflows` — should show ABM BDR workflow
4. Click "Create Skill" (as admin) — form should render with tools multi-select from adapter registry
5. Click "Edit" on a skill — edit form should pre-populate with skill data
6. Click "Create Workflow" — builder should show skill catalog on left
7. Click "Edit" on the ABM BDR workflow — builder should show existing pipeline pre-populated
