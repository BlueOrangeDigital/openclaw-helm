import { describe, it, expect, vi, beforeEach } from "vitest";
import { AgentExecutor } from "./agent-executor";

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
  };

  const mockCostTracking = {};
  const mockLifecycle = {};

  let executor: AgentExecutor;

  beforeEach(() => {
    vi.clearAllMocks();
    executor = new AgentExecutor(
      mockPrisma as never,
      mockWorkflowEngine as never,
      mockCostTracking as never,
      mockLifecycle as never,
    );
  });

  it("executes when agent is RUNNING — calls evaluateStage, updates lastActivityAt, creates auditLog", async () => {
    const agentId = "agent-1";
    const stage = { name: "research", approvalGate: false, transitions: { onComplete: null } };

    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue({
      id: agentId,
      state: "RUNNING",
      workflowTemplate: { stageDefinitions: [stage] },
    });

    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "EXECUTE",
      stage,
    });

    mockPrisma.agentInstance.update.mockResolvedValue({});
    mockPrisma.auditLog.create.mockResolvedValue({});

    await executor.execute(agentId);

    expect(mockPrisma.agentInstance.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: agentId },
      include: { workflowTemplate: true },
    });

    expect(mockWorkflowEngine.evaluateStage).toHaveBeenCalledWith(agentId);

    expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
      where: { id: agentId },
      data: { lastActivityAt: expect.any(Date) },
    });

    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        actorType: "SYSTEM",
        actorId: "system",
        action: "STAGE_EXECUTED",
        resourceType: "AgentInstance",
        resourceId: agentId,
        details: { stage: "research" },
        outcome: "SUCCESS",
        agentInstanceId: agentId,
      },
    });
  });

  it("skips when agent is not RUNNING (e.g., PAUSED)", async () => {
    const agentId = "agent-2";

    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue({
      id: agentId,
      state: "PAUSED",
      workflowTemplate: {},
    });

    await executor.execute(agentId);

    expect(mockWorkflowEngine.evaluateStage).not.toHaveBeenCalled();
    expect(mockPrisma.agentInstance.update).not.toHaveBeenCalled();
    expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
  });

  it("skips when evaluateStage returns NEEDS_APPROVAL", async () => {
    const agentId = "agent-3";
    const stage = { name: "deploy", approvalGate: true, transitions: { onComplete: null } };

    mockPrisma.agentInstance.findUniqueOrThrow.mockResolvedValue({
      id: agentId,
      state: "RUNNING",
      workflowTemplate: { stageDefinitions: [stage] },
    });

    mockWorkflowEngine.evaluateStage.mockResolvedValue({
      action: "NEEDS_APPROVAL",
      stage,
    });

    await executor.execute(agentId);

    expect(mockWorkflowEngine.evaluateStage).toHaveBeenCalledWith(agentId);
    expect(mockPrisma.agentInstance.update).not.toHaveBeenCalled();
    expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
  });
});
