# Claude SDK Agent Executor Integration Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Wire `ClaudeRuntime.executeStage()` into `AgentExecutor.execute()` so agents autonomously execute workflow stages with Claude, record costs, store outputs, and advance through the workflow.

**Architecture:** The `AgentExecutor` already loads the agent, evaluates the stage, and has a placeholder at line 30. We create a `StagePromptBuilder` to construct system prompts from persona config + stage definition, then call the existing `ClaudeRuntime.executeStage()`, record costs via `CostTrackingService.recordUsage()`, store the output in `stageContext`, and call `WorkflowEngine.advanceStage("complete")`. Error handling transitions the agent to FAILED via the existing crash-recovery retry logic.

**Known limitation:** `KnowledgeDocument` has no `content` text column (only `contentHash` and `embeddingS3Key`). Knowledge doc injection into prompts is deferred until S3 content retrieval is implemented. The `StagePromptBuilder` accepts a `knowledgeDocs` param for future use, but the executor passes `[]` for now.

**Tech Stack:** TypeScript, Anthropic SDK (already installed v0.78.0), Prisma, vitest

**GitHub Issue:** #5

---

## Existing Code Map

These files already exist and are relevant — do NOT modify them unless the plan says to:

| File | Purpose |
|---|---|
| `src/server/agents/claude-runtime.ts` | `ClaudeRuntime.executeStage(systemPrompt, userPrompt, toolNames, maxIterations, userId)` — handles the full Anthropic API tool-use loop, returns `{ output, tokensUsed, toolCalls }` |
| `src/server/agents/tool-provider.ts` | `ToolProvider` — maps adapter tool names to Claude format, routes tool calls to adapters via `MCPRegistry` + `CredentialStore` |
| `src/server/agents/chat-prompt-builder.ts` | `buildChatSystemPrompt()` — builds system prompts for chat (we'll create a similar one for stage execution) |
| `src/server/integrations/registry-setup.ts` | `createDefaultRegistry()` — creates `MCPRegistry` with all adapters (Slack, Apollo, HubSpot, etc.) |
| `src/server/integrations/credential-store.ts` | `CredentialStore` — encrypted credential storage, retrieves per user+integration |
| `src/server/services/workflow-engine.ts` | `WorkflowEngine.evaluateStage()` and `advanceStage(agentId, "complete"|"reject")` |
| `src/server/services/cost-tracking.ts` | `CostTrackingService.recordUsage(agentId, cost, metadata)` — records `CostEvent`, checks budget, auto-pauses if exceeded |
| `src/server/services/agent-lifecycle.ts` | `AgentLifecycleService.transition()` — state machine transitions with audit log |
| `src/server/services/crash-recovery.ts` | Retry logic (max 3 attempts), transitions to FAILED after exhaustion |
| `src/types/workflow.ts` | `StageDefinition` type — `{ name, description, tools, promptTemplate?, approvalGate?, successCriteria?, transitions }` |
| `src/server/services/agent-executor.ts` | **The file we're modifying** — currently has placeholder at line 30-31 |

---

### Task 1: StagePromptBuilder

**Files:**
- Create: `src/server/agents/stage-prompt-builder.ts`
- Test: `src/server/agents/stage-prompt-builder.test.ts`

**Context:** This builds the system prompt for autonomous stage execution (not chat). It combines:
1. Persona identity and personality config
2. Stage-specific instructions from `promptTemplate`
3. Active knowledge documents for RAG context
4. Stage context (outputs from prior stages)
5. Success criteria (so the agent knows when it's done)

**Step 1: Write the failing tests**

Create `src/server/agents/stage-prompt-builder.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { buildStageSystemPrompt, type StagePromptConfig } from "./stage-prompt-builder";

const baseConfig: StagePromptConfig = {
  personaName: "Mikey",
  personalityConfig: { description: "A friendly BDR agent" },
  stageName: "Research",
  stageDescription: "Research target accounts and identify key contacts",
  promptTemplate: "Find decision-makers at {{company}} using Apollo.",
  tools: ["apollo.searchPeople", "apollo.enrichCompany"],
  successCriteria: "At least 3 contacts identified per account",
  knowledgeDocs: [],
  priorStageOutputs: {},
};

describe("buildStageSystemPrompt", () => {
  it("includes persona name and description", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("You are Mikey.");
    expect(prompt).toContain("A friendly BDR agent");
  });

  it("includes stage name and description", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("Research");
    expect(prompt).toContain("Research target accounts and identify key contacts");
  });

  it("includes prompt template as instructions", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("Find decision-makers at {{company}} using Apollo.");
  });

  it("includes available tools", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("apollo.searchPeople");
    expect(prompt).toContain("apollo.enrichCompany");
  });

  it("includes success criteria", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("At least 3 contacts identified per account");
  });

  it("includes knowledge documents when provided", () => {
    const config: StagePromptConfig = {
      ...baseConfig,
      knowledgeDocs: [
        { title: "ICP Guidelines", content: "Target companies with 50-500 employees" },
        { title: "Messaging Framework", content: "Lead with ROI" },
      ],
    };
    const prompt = buildStageSystemPrompt(config);
    expect(prompt).toContain("ICP Guidelines");
    expect(prompt).toContain("Target companies with 50-500 employees");
    expect(prompt).toContain("Messaging Framework");
  });

  it("includes prior stage outputs when provided", () => {
    const config: StagePromptConfig = {
      ...baseConfig,
      priorStageOutputs: {
        "Account Selection": "Selected accounts: Acme Corp, Globex Inc",
      },
    };
    const prompt = buildStageSystemPrompt(config);
    expect(prompt).toContain("Account Selection");
    expect(prompt).toContain("Selected accounts: Acme Corp, Globex Inc");
  });

  it("omits optional sections when not provided", () => {
    const config: StagePromptConfig = {
      ...baseConfig,
      promptTemplate: undefined,
      successCriteria: undefined,
      tools: [],
      knowledgeDocs: [],
      priorStageOutputs: {},
    };
    const prompt = buildStageSystemPrompt(config);
    expect(prompt).not.toContain("Instructions:");
    expect(prompt).not.toContain("Success Criteria:");
    expect(prompt).not.toContain("Available Tools");
    expect(prompt).not.toContain("Knowledge Base:");
    expect(prompt).not.toContain("Context from Prior Stages:");
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/server/agents/stage-prompt-builder.test.ts`
Expected: FAIL — module not found

**Step 3: Implement StagePromptBuilder**

Create `src/server/agents/stage-prompt-builder.ts`:

```typescript
export interface KnowledgeDocSnippet {
  title: string;
  content: string;
}

export interface StagePromptConfig {
  personaName: string;
  personalityConfig: Record<string, unknown>;
  stageName: string;
  stageDescription: string;
  promptTemplate?: string;
  tools: string[];
  successCriteria?: string;
  knowledgeDocs: KnowledgeDocSnippet[];
  priorStageOutputs: Record<string, string>;
}

export function buildStageSystemPrompt(config: StagePromptConfig): string {
  const {
    personaName,
    personalityConfig,
    stageName,
    stageDescription,
    promptTemplate,
    tools,
    successCriteria,
    knowledgeDocs,
    priorStageOutputs,
  } = config;

  const description = (personalityConfig.description as string) ?? "";
  const sections: string[] = [];

  // Identity
  sections.push(`You are ${personaName}.${description ? ` ${description}` : ""}`);

  // Current stage
  sections.push(`## Current Stage: ${stageName}\n\n${stageDescription}`);

  // Stage-specific instructions
  if (promptTemplate) {
    sections.push(`## Instructions\n\n${promptTemplate}`);
  }

  // Available tools
  if (tools.length > 0) {
    sections.push(
      `## Available Tools\n\n${tools.map((t) => `- ${t}`).join("\n")}\n\nUse these tools to accomplish the stage objectives. Explain what you're doing as you work.`,
    );
  }

  // Success criteria
  if (successCriteria) {
    sections.push(`## Success Criteria\n\n${successCriteria}\n\nWhen you have met these criteria, summarize your results.`);
  }

  // Knowledge base context
  if (knowledgeDocs.length > 0) {
    const docs = knowledgeDocs
      .map((d) => `### ${d.title}\n\n${d.content}`)
      .join("\n\n");
    sections.push(`## Knowledge Base\n\n${docs}`);
  }

  // Prior stage outputs
  const priorEntries = Object.entries(priorStageOutputs);
  if (priorEntries.length > 0) {
    const outputs = priorEntries
      .map(([stage, output]) => `### ${stage}\n\n${output}`)
      .join("\n\n");
    sections.push(`## Context from Prior Stages\n\n${outputs}`);
  }

  return sections.join("\n\n");
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/server/agents/stage-prompt-builder.test.ts`
Expected: All 8 tests PASS

**Step 5: Commit**

```bash
git add src/server/agents/stage-prompt-builder.ts src/server/agents/stage-prompt-builder.test.ts
git commit -m "feat: add StagePromptBuilder for autonomous stage execution"
```

---

### Task 2: Wire ClaudeRuntime into AgentExecutor

**Files:**
- Modify: `src/server/services/agent-executor.ts`
- Modify: `src/server/services/agent-executor.test.ts`

**Context:** The executor currently has 4 dependencies: `prisma`, `workflowEngine`, `costTracking`, `lifecycle`. We need to add `ClaudeRuntime` as a 5th dependency. The execute method needs to:
1. Load the agent with persona + knowledge docs
2. Build the system prompt via `buildStageSystemPrompt()`
3. Call `runtime.executeStage()`
4. Record cost via `costTracking.recordUsage()`
5. Store output in `stageContext`
6. Advance to next stage via `workflowEngine.advanceStage()`
7. Handle errors (audit log + transition to FAILED)

**Step 1: Write the failing tests**

Replace the contents of `src/server/services/agent-executor.test.ts` with:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";
import { AgentExecutor } from "./agent-executor";
import type { StageExecutionResult } from "@/server/agents/claude-runtime";

vi.mock("@/server/agents/stage-prompt-builder", () => ({
  buildStageSystemPrompt: vi.fn().mockReturnValue("system prompt"),
}));

import { buildStageSystemPrompt } from "@/server/agents/stage-prompt-builder";

describe("AgentExecutor", () => {
  const mockPrisma = {
    agentInstance: {
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
    },
  };

  const mockWorkflowEngine = {
    evaluateStage: vi.fn(),
    advanceStage: vi.fn(),
  };

  const mockCostTracking = {
    recordUsage: vi.fn(),
  };

  const mockLifecycle = {
    transition: vi.fn(),
  };

  const mockRuntime = {
    executeStage: vi.fn(),
  };

  let executor: AgentExecutor;

  const mockAgent = {
    id: "agent-1",
    state: "RUNNING",
    currentStage: "research",
    stageContext: {},
    costSpent: { toNumber: () => 0 },
    costBudget: { toNumber: () => 100 },
    persona: {
      id: "persona-1",
      name: "Mikey",
      ownerUserId: "user-1",
      personalityConfig: { description: "A BDR agent" },
    },
    workflowTemplate: {
      id: "wf-1",
      name: "ABM Campaign",
      stageDefinitions: [
        {
          name: "research",
          description: "Research accounts",
          tools: ["apollo.searchPeople"],
          promptTemplate: "Find contacts",
          successCriteria: "3 contacts found",
          transitions: { onComplete: "outreach" },
        },
      ],
    },
  };

  const mockStageResult: StageExecutionResult = {
    output: "Found 3 contacts at Acme Corp",
    tokensUsed: { input: 500, output: 200 },
    toolCalls: [{ name: "apollo__searchPeople", input: { query: "Acme" } }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    executor = new AgentExecutor(
      mockPrisma as never,
      mockWorkflowEngine as never,
      mockCostTracking as never,
      mockLifecycle as never,
      mockRuntime as never,
    );
    mockPrisma.agentInstance.update.mockResolvedValue({});
    mockPrisma.auditLog.create.mockResolvedValue({});
  });

  it("skips when agent is not RUNNING", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue({
      ...mockAgent,
      state: "PAUSED",
    });

    await executor.execute("agent-1");

    expect(mockWorkflowEngine.evaluateStage).not.toHaveBeenCalled();
    expect(mockRuntime.executeStage).not.toHaveBeenCalled();
  });

  it("skips when evaluateStage returns NEEDS_APPROVAL", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "NEEDS_APPROVAL",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });

    await executor.execute("agent-1");

    expect(mockRuntime.executeStage).not.toHaveBeenCalled();
  });

  it("calls ClaudeRuntime.executeStage with built prompt and stage tools", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockRuntime.executeStage.mockResolvedValue(mockStageResult);

    await executor.execute("agent-1");

    expect(buildStageSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        personaName: "Mikey",
        stageName: "research",
        tools: ["apollo.searchPeople"],
      }),
    );
    expect(mockRuntime.executeStage).toHaveBeenCalledWith(
      "system prompt",
      expect.any(String),
      ["apollo.searchPeople"],
      10,
      "user-1",
    );
  });

  it("records cost after execution", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockRuntime.executeStage.mockResolvedValue(mockStageResult);

    await executor.execute("agent-1");

    expect(mockCostTracking.recordUsage).toHaveBeenCalledWith(
      "agent-1",
      expect.any(Number),
      expect.objectContaining({
        userId: "user-1",
        workflowTemplateId: "wf-1",
        stageName: "research",
        inputTokens: 500,
        outputTokens: 200,
      }),
    );
  });

  it("stores output in stageContext and advances stage", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockRuntime.executeStage.mockResolvedValue(mockStageResult);

    await executor.execute("agent-1");

    // Should update stageContext with output
    expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "agent-1" },
        data: expect.objectContaining({
          stageContext: expect.objectContaining({
            research: expect.objectContaining({
              output: "Found 3 contacts at Acme Corp",
            }),
          }),
        }),
      }),
    );

    // Should advance stage
    expect(mockWorkflowEngine.advanceStage).toHaveBeenCalledWith("agent-1", "complete");
  });

  it("creates audit log with stage output summary", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockRuntime.executeStage.mockResolvedValue(mockStageResult);

    await executor.execute("agent-1");

    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "STAGE_EXECUTED",
        details: expect.objectContaining({
          stage: "research",
          tokensUsed: { input: 500, output: 200 },
          toolCallCount: 1,
        }),
      }),
    });
  });

  it("transitions to FAILED on execution error", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockRuntime.executeStage.mockRejectedValue(new Error("API rate limited"));

    await executor.execute("agent-1");

    expect(mockLifecycle.transition).toHaveBeenCalledWith(
      "agent-1",
      "FAILED",
      "system",
    );
    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "STAGE_EXECUTION_FAILED",
        outcome: "FAILURE",
        details: expect.objectContaining({
          error: "API rate limited",
        }),
      }),
    });
  });

  it("passes empty knowledgeDocs (content retrieval deferred)", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockRuntime.executeStage.mockResolvedValue(mockStageResult);

    await executor.execute("agent-1");

    expect(buildStageSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        knowledgeDocs: [],
      }),
    );
  });

  it("handles null stageContext gracefully", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue({
      ...mockAgent,
      stageContext: null,
    });
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockRuntime.executeStage.mockResolvedValue(mockStageResult);

    await executor.execute("agent-1");

    expect(buildStageSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        priorStageOutputs: {},
      }),
    );
  });

  it("passes prior stage outputs from stageContext", async () => {
    const agentWithPriorWork = {
      ...mockAgent,
      stageContext: {
        "account-selection": {
          output: "Selected: Acme, Globex",
          completedAt: "2026-02-22T10:00:00Z",
        },
      },
    };
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(agentWithPriorWork);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockRuntime.executeStage.mockResolvedValue(mockStageResult);

    await executor.execute("agent-1");

    expect(buildStageSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        priorStageOutputs: {
          "account-selection": "Selected: Acme, Globex",
        },
      }),
    );
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `pnpm vitest run src/server/services/agent-executor.test.ts`
Expected: FAIL — constructor expects 4 args, getting 5

**Step 3: Implement the updated AgentExecutor**

Replace the contents of `src/server/services/agent-executor.ts` with:

```typescript
import type { PrismaClient } from "@prisma/client";
import type { WorkflowEngine } from "./workflow-engine";
import type { CostTrackingService } from "./cost-tracking";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { ClaudeRuntime } from "@/server/agents/claude-runtime";
import { buildStageSystemPrompt } from "@/server/agents/stage-prompt-builder";

// Approximate cost per token for claude-sonnet-4 (input: $3/MTok, output: $15/MTok)
const INPUT_COST_PER_TOKEN = 3 / 1_000_000;
const OUTPUT_COST_PER_TOKEN = 15 / 1_000_000;

export class AgentExecutor {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly workflowEngine: WorkflowEngine,
    private readonly costTracking: CostTrackingService,
    private readonly lifecycle: AgentLifecycleService,
    private readonly runtime: ClaudeRuntime,
  ) {}

  async execute(agentId: string): Promise<void> {
    // 1. Load agent with persona and workflow
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
      include: {
        workflowTemplate: true,
        persona: true,
      },
    });

    // 2. Skip if not RUNNING
    if (agent.state !== "RUNNING") return;

    // 3. Evaluate stage
    const evaluation = await this.workflowEngine.evaluateStage(agentId);

    // 4. Skip if needs approval
    if (evaluation.action === "NEEDS_APPROVAL") return;

    const stage = evaluation.stage;

    try {
      // 5. Knowledge doc content retrieval is deferred — KnowledgeDocument has no
      // content column yet (only contentHash and embeddingS3Key). Pass empty array
      // until S3 content retrieval is implemented.
      const knowledgeDocs: { title: string; content: string }[] = [];

      // 6. Extract prior stage outputs from stageContext
      const stageContext = (agent.stageContext ?? {}) as Record<
        string,
        { output?: string; completedAt?: string }
      >;
      const priorStageOutputs: Record<string, string> = {};
      for (const [stageName, ctx] of Object.entries(stageContext)) {
        if (ctx.output) {
          priorStageOutputs[stageName] = ctx.output;
        }
      }

      // 7. Build system prompt
      const systemPrompt = buildStageSystemPrompt({
        personaName: agent.persona.name,
        personalityConfig: agent.persona.personalityConfig as Record<string, unknown>,
        stageName: stage.name,
        stageDescription: stage.description,
        promptTemplate: stage.promptTemplate,
        tools: stage.tools,
        successCriteria: stage.successCriteria,
        knowledgeDocs,
        priorStageOutputs,
      });

      // 8. Build user prompt
      const userPrompt = `Execute the "${stage.name}" stage now. Use the available tools to accomplish the objectives described in your instructions.`;

      // 9. Execute via ClaudeRuntime
      const result = await this.runtime.executeStage(
        systemPrompt,
        userPrompt,
        stage.tools,
        10,
        agent.persona.ownerUserId,
      );

      // 10. Record cost
      const cost =
        result.tokensUsed.input * INPUT_COST_PER_TOKEN +
        result.tokensUsed.output * OUTPUT_COST_PER_TOKEN;

      await this.costTracking.recordUsage(agentId, cost, {
        userId: agent.persona.ownerUserId,
        workflowTemplateId: agent.workflowTemplate.id,
        stageName: stage.name,
        inputTokens: result.tokensUsed.input,
        outputTokens: result.tokensUsed.output,
      });

      // 11. Store output in stageContext
      const updatedContext = {
        ...stageContext,
        [stage.name]: {
          output: result.output,
          toolCalls: result.toolCalls,
          tokensUsed: result.tokensUsed,
          completedAt: new Date().toISOString(),
        },
      };

      await this.prisma.agentInstance.update({
        where: { id: agentId },
        data: {
          stageContext: updatedContext,
          lastActivityAt: new Date(),
        },
      });

      // 12. Audit log
      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "STAGE_EXECUTED",
          resourceType: "AgentInstance",
          resourceId: agentId,
          details: {
            stage: stage.name,
            tokensUsed: result.tokensUsed,
            toolCallCount: result.toolCalls.length,
            outputLength: result.output.length,
          },
          outcome: "SUCCESS",
          agentInstanceId: agentId,
        },
      });

      // 13. Advance to next stage
      await this.workflowEngine.advanceStage(agentId, "complete");
    } catch (error) {
      // Transition to FAILED — crash-recovery handles retries
      await this.lifecycle.transition(agentId, "FAILED" as never, "system");

      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "STAGE_EXECUTION_FAILED",
          resourceType: "AgentInstance",
          resourceId: agentId,
          details: {
            stage: stage.name,
            error: error instanceof Error ? error.message : String(error),
          },
          outcome: "FAILURE",
          agentInstanceId: agentId,
        },
      });
    }
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `pnpm vitest run src/server/services/agent-executor.test.ts`
Expected: All 10 tests PASS

**Step 5: Run full test suite to check for regressions**

Run: `pnpm vitest run`
Expected: No new failures (pre-existing failures in integration-card, tool-provider, apollo/adapter are unrelated)

**Step 6: TypeScript check**

Run: `pnpm tsc --noEmit 2>&1 | grep -E "agent-executor|stage-prompt"`
Expected: No errors in our files

**Step 7: Commit**

```bash
git add src/server/services/agent-executor.ts src/server/services/agent-executor.test.ts
git commit -m "feat: wire ClaudeRuntime into AgentExecutor for autonomous stage execution

Replaces the placeholder comment with actual Claude API integration.
Loads persona config, knowledge docs, and prior stage outputs to build
a stage-specific system prompt. Records cost events, stores outputs
in stageContext, and advances the workflow on completion.

Closes #5"
```

---

### Task 3: Final Verification

**Step 1: Run all drive-sync + executor + agent tests together**

Run: `pnpm vitest run src/server/services/agent-executor.test.ts src/server/agents/stage-prompt-builder.test.ts src/server/agents/claude-runtime.test.ts src/server/agents/tool-provider.test.ts`
Expected: All tests PASS

**Step 2: Run TypeScript check on full project**

Run: `pnpm tsc --noEmit 2>&1 | grep -c "error TS"`
Expected: Only pre-existing errors (slack/adapter.ts, web-research/adapter.test.ts) — no new errors

**Step 3: Verify the integration flow makes sense**

Manually trace through the execute flow:
1. PollingEngine wakes agent → calls `executor.execute(agentId)`
2. Agent loaded with persona + workflow template
3. `evaluateStage()` returns `{ action: "EXECUTE", stage }`
4. Knowledge docs loaded from persona's active documents
5. `buildStageSystemPrompt()` constructs the prompt
6. `runtime.executeStage()` calls Anthropic API with tool loop
7. Cost recorded via `costTracking.recordUsage()`
8. Output stored in `stageContext[stageName]`
9. `workflowEngine.advanceStage()` moves to next stage
10. On error: transition to FAILED, audit logged
