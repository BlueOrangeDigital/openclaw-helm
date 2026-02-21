import { describe, it, expect, vi, beforeEach } from "vitest";
import { WorkflowEngine } from "@/server/services/workflow-engine";
import { ApprovalService } from "@/server/services/approval";
import { AgentLifecycleService } from "@/server/services/agent-lifecycle";
import type { PrismaClient, ApprovalRequest } from "@prisma/client";
import { Prisma } from "@prisma/client";
import type { StageDefinition } from "@/types/workflow";

function createMockPrisma() {
  const mock = {
    agentInstance: {
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      groupBy: vi.fn(),
    },
    approvalRequest: {
      create: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    auditLog: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    $transaction: vi.fn(),
  } as unknown as PrismaClient;

  vi.mocked(mock.$transaction).mockImplementation(async (fn: any) => {
    return fn(mock);
  });

  return mock;
}

const threeStageWorkflow: StageDefinition[] = [
  {
    name: "stage-1",
    description: "First stage",
    tools: ["tool-a"],
    transitions: { onComplete: "stage-2" },
  },
  {
    name: "stage-2",
    description: "Second stage with approval",
    tools: ["tool-b"],
    approvalGate: {
      type: "BINARY",
      approverRoles: ["reviewer"],
    },
    transitions: { onComplete: "stage-3" },
  },
  {
    name: "stage-3",
    description: "Final stage",
    tools: ["tool-c"],
    transitions: { onComplete: null },
  },
];

function makeAgentWithWorkflow(overrides: Record<string, unknown> = {}) {
  return {
    id: "agent_1",
    personaId: "persona_1",
    workflowTemplateId: "wf_1",
    workflowVersion: 1,
    state: "RUNNING",
    currentStage: null,
    stageContext: {},
    costBudget: new Prisma.Decimal(10),
    costSpent: new Prisma.Decimal(0),
    pollingIntervalMin: 30,
    lastActivityAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    workflowTemplate: {
      id: "wf_1",
      name: "Test Workflow",
      description: "Test",
      version: 1,
      stageDefinitions: threeStageWorkflow,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    ...overrides,
  };
}

function makeApproval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    id: "approval_1",
    agentInstanceId: "agent_1",
    stageName: "stage-2",
    approvalType: "BINARY",
    payload: {},
    status: "PENDING",
    approverUserId: "user_1",
    resolvedById: null,
    resolvedAt: null,
    escalationCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as ApprovalRequest;
}

describe("Workflow Execution Integration", () => {
  let mockPrisma: PrismaClient;
  let lifecycleService: AgentLifecycleService;
  let approvalService: ApprovalService;
  let workflowEngine: WorkflowEngine;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma = createMockPrisma();
    lifecycleService = new AgentLifecycleService(mockPrisma);
    approvalService = new ApprovalService(mockPrisma, lifecycleService);
    workflowEngine = new WorkflowEngine(mockPrisma, approvalService, lifecycleService);
  });

  describe("stage evaluation with approval gate", () => {
    it("returns NEEDS_APPROVAL when no resolved approval exists, then EXECUTE after approval", async () => {
      const agent = makeAgentWithWorkflow({ currentStage: "stage-2" });

      // First evaluation: no resolved approval
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent as any);
      vi.mocked(mockPrisma.approvalRequest.findMany).mockResolvedValue([]);

      const firstEval = await workflowEngine.evaluateStage("agent_1");
      expect(firstEval.action).toBe("NEEDS_APPROVAL");
      expect(firstEval.stage.name).toBe("stage-2");

      // Second evaluation: approval has been resolved
      const resolvedApproval = makeApproval({
        stageName: "stage-2",
        status: "APPROVED" as any,
        resolvedById: "user_1",
        resolvedAt: new Date(),
      });

      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent as any);
      vi.mocked(mockPrisma.approvalRequest.findMany).mockResolvedValue([resolvedApproval]);

      const secondEval = await workflowEngine.evaluateStage("agent_1");
      expect(secondEval.action).toBe("EXECUTE");
      expect(secondEval.stage.name).toBe("stage-2");
    });
  });

  describe("stage advancement to completion", () => {
    it("transitions agent to COMPLETED when last stage completes", async () => {
      const agent = makeAgentWithWorkflow({ currentStage: "stage-3" });
      const completedAgent = { ...agent, state: "COMPLETED" };

      // advanceStage fetches the agent
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent as any);
      // lifecycle.transition (via $transaction) will update to COMPLETED
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(completedAgent as any);

      await workflowEngine.advanceStage("agent_1", "complete");

      // Verify lifecycle.transition was called with COMPLETED (through $transaction)
      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: {
          state: "COMPLETED",
          lastActivityAt: expect.any(Date),
        },
      });

      // Verify audit log was created
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "STATE_TRANSITION",
          details: { from: "RUNNING", to: "COMPLETED" },
        }),
      });
    });
  });

  describe("multi-stage workflow progression", () => {
    it("progresses through stages with approval gate on stage 2", async () => {
      // Stage 1: no approval gate, should EXECUTE
      const agentStage1 = makeAgentWithWorkflow({ currentStage: "stage-1" });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agentStage1 as any);

      const eval1 = await workflowEngine.evaluateStage("agent_1");
      expect(eval1.action).toBe("EXECUTE");
      expect(eval1.stage.name).toBe("stage-1");

      // Advance from stage 1 to stage 2
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agentStage1 as any);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({
        ...agentStage1,
        currentStage: "stage-2",
      } as any);

      await workflowEngine.advanceStage("agent_1", "complete");

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: { currentStage: "stage-2" },
      });

      // Stage 2: has approval gate, no approval yet -> NEEDS_APPROVAL
      const agentStage2 = makeAgentWithWorkflow({ currentStage: "stage-2" });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agentStage2 as any);
      vi.mocked(mockPrisma.approvalRequest.findMany).mockResolvedValue([]);

      const eval2 = await workflowEngine.evaluateStage("agent_1");
      expect(eval2.action).toBe("NEEDS_APPROVAL");
      expect(eval2.stage.name).toBe("stage-2");

      // After approval is resolved, stage 2 should EXECUTE
      const resolvedApproval = makeApproval({
        stageName: "stage-2",
        status: "APPROVED" as any,
      });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agentStage2 as any);
      vi.mocked(mockPrisma.approvalRequest.findMany).mockResolvedValue([resolvedApproval]);

      const eval2Resolved = await workflowEngine.evaluateStage("agent_1");
      expect(eval2Resolved.action).toBe("EXECUTE");
      expect(eval2Resolved.stage.name).toBe("stage-2");

      // Advance from stage 2 to stage 3
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agentStage2 as any);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({
        ...agentStage2,
        currentStage: "stage-3",
      } as any);

      await workflowEngine.advanceStage("agent_1", "complete");

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: { currentStage: "stage-3" },
      });
    });
  });
});
