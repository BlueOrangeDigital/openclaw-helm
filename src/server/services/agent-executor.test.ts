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
    userProfile: {
      findUnique: vi.fn(),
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

  const mockNotificationService = {
    sendApprovalRequest: vi.fn(),
  };

  const mockPollingEngine = {
    scheduleEscalationCheck: vi.fn(),
  };

  const mockApprovalService = {
    create: vi.fn(),
    findByAgent: vi.fn(),
  };

  let executor: AgentExecutor;
  let executorWithApproval: AgentExecutor;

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
      owner: { name: "Test User", email: "test@example.com" },
    },
    workflowTemplate: {
      id: "wf-1",
      name: "ABM Campaign",
      description: "Target enterprise accounts for ABM outreach",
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
    executorWithApproval = new AgentExecutor(
      mockPrisma as never,
      mockWorkflowEngine as never,
      mockCostTracking as never,
      mockLifecycle as never,
      mockRuntime as never,
      mockNotificationService as never,
      mockPollingEngine as never,
      mockApprovalService as never,
    );
    mockPrisma.agentInstance.update.mockResolvedValue({});
    mockPrisma.auditLog.create.mockResolvedValue({});
    mockPrisma.userProfile.findUnique.mockResolvedValue(null);
    mockNotificationService.sendApprovalRequest.mockResolvedValue(undefined);
    mockPollingEngine.scheduleEscalationCheck.mockResolvedValue(undefined);
    mockApprovalService.findByAgent.mockResolvedValue([]);
    mockApprovalService.create.mockResolvedValue({
      id: "apr-1",
      agentInstanceId: "agent-1",
      stageName: "research",
      status: "PENDING",
    });
  });

  it("throws when agent is not RUNNING", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue({
      ...mockAgent,
      state: "PAUSED",
    });

    await expect(executor.execute("agent-1")).rejects.toThrow(
      "Agent is not in RUNNING state",
    );

    expect(mockWorkflowEngine.evaluateStage).not.toHaveBeenCalled();
    expect(mockRuntime.executeStage).not.toHaveBeenCalled();
  });

  it("throws when evaluateStage returns NEEDS_APPROVAL", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "NEEDS_APPROVAL",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });

    await expect(executor.execute("agent-1")).rejects.toThrow(
      "Stage requires approval before execution",
    );

    expect(mockRuntime.executeStage).not.toHaveBeenCalled();
  });

  it("creates approval, sends notification, and schedules escalation on NEEDS_APPROVAL", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "NEEDS_APPROVAL",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockLifecycle.transition.mockResolvedValue({});

    await expect(executorWithApproval.execute("agent-1")).rejects.toThrow(
      "Stage requires approval before execution",
    );

    expect(mockApprovalService.create).toHaveBeenCalledWith({
      agentInstanceId: "agent-1",
      stageName: "research",
      approvalType: "BINARY",
      payload: { description: "Research accounts" },
      approverUserId: "user-1",
    });

    expect(mockNotificationService.sendApprovalRequest).toHaveBeenCalledWith(
      "agent-1",
      "apr-1",
      "research",
      "Research accounts",
    );

    expect(mockPollingEngine.scheduleEscalationCheck).toHaveBeenCalledWith(
      "apr-1",
      15 * 60 * 1000,
    );
  });

  it("does not create duplicate approval if one is already pending", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "NEEDS_APPROVAL",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockApprovalService.findByAgent.mockResolvedValue([
      { id: "apr-existing", stageName: "research", status: "PENDING" },
    ]);

    await expect(executorWithApproval.execute("agent-1")).rejects.toThrow(
      "Stage requires approval before execution",
    );

    expect(mockApprovalService.create).not.toHaveBeenCalled();
    expect(mockNotificationService.sendApprovalRequest).not.toHaveBeenCalled();
    expect(mockPollingEngine.scheduleEscalationCheck).not.toHaveBeenCalled();
  });

  it("still throws without creating approval when services are not injected", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "NEEDS_APPROVAL",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });

    await expect(executor.execute("agent-1")).rejects.toThrow(
      "Stage requires approval before execution",
    );

    expect(mockApprovalService.create).not.toHaveBeenCalled();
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
        workflowName: "ABM Campaign",
        workflowDescription: "Target enterprise accounts for ABM outreach",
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

  it("transitions to FAILED on execution error and re-throws", async () => {
    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue(mockAgent);
    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage: mockAgent.workflowTemplate.stageDefinitions[0],
    });
    mockRuntime.executeStage.mockRejectedValue(new Error("API rate limited"));

    await expect(executor.execute("agent-1")).rejects.toThrow("API rate limited");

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
