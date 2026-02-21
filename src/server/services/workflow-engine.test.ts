import { describe, it, expect, vi, beforeEach } from "vitest";
import { WorkflowEngine } from "./workflow-engine";
import type { PrismaClient } from "@prisma/client";
import type { ApprovalService } from "./approval";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { StageDefinition } from "@/types/workflow";

const stageDefinitions: StageDefinition[] = [
  {
    name: "research",
    description: "Research phase",
    tools: ["web-search"],
    transitions: { onComplete: "review", onReject: "research" },
  },
  {
    name: "review",
    description: "Review phase",
    tools: ["slack"],
    approvalGate: { type: "BINARY", approverRoles: ["ADMIN"] },
    transitions: { onComplete: "publish", onReject: "research" },
  },
  {
    name: "publish",
    description: "Final publish",
    tools: ["slack"],
    transitions: { onComplete: null },
  },
];

const mockLifecycle: AgentLifecycleService = {
  transition: vi.fn(),
} as unknown as AgentLifecycleService;

const mockApprovalService: ApprovalService = {
  findByAgent: vi.fn(),
} as unknown as ApprovalService;

const mockPrisma = {
  agentInstance: {
    findUniqueOrThrow: vi.fn(),
    update: vi.fn(),
  },
} as unknown as PrismaClient;

function makeAgent(overrides: Record<string, unknown> = {}) {
  return {
    id: "agent_1",
    state: "RUNNING",
    currentStage: "research",
    workflowTemplate: {
      id: "wt_1",
      stageDefinitions,
    },
    ...overrides,
  };
}

describe("WorkflowEngine", () => {
  let engine: WorkflowEngine;

  beforeEach(() => {
    vi.clearAllMocks();
    engine = new WorkflowEngine(mockPrisma, mockApprovalService, mockLifecycle);
  });

  describe("evaluateStage", () => {
    it("returns EXECUTE when stage has no approval gate", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent() as never,
      );

      const result = await engine.evaluateStage("agent_1");

      expect(result.action).toBe("EXECUTE");
      expect(result.stage.name).toBe("research");
    });

    it("sets currentStage to first stage when agent has no currentStage", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ currentStage: null }) as never,
      );
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(
        makeAgent({ currentStage: "research" }) as never,
      );

      const result = await engine.evaluateStage("agent_1");

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: { currentStage: "research" },
      });
      expect(result.action).toBe("EXECUTE");
      expect(result.stage.name).toBe("research");
    });

    it("returns NEEDS_APPROVAL when stage has approvalGate and no resolved approval", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ currentStage: "review" }) as never,
      );
      vi.mocked(mockApprovalService.findByAgent).mockResolvedValue([]);

      const result = await engine.evaluateStage("agent_1");

      expect(result.action).toBe("NEEDS_APPROVAL");
      expect(result.stage.name).toBe("review");
    });

    it("returns EXECUTE when stage has approvalGate with resolved approval", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ currentStage: "review" }) as never,
      );
      vi.mocked(mockApprovalService.findByAgent).mockResolvedValue([
        {
          id: "apr_1",
          stageName: "review",
          status: "APPROVED",
        },
      ] as never);

      const result = await engine.evaluateStage("agent_1");

      expect(result.action).toBe("EXECUTE");
      expect(result.stage.name).toBe("review");
    });

    it("throws when currentStage does not exist in stage definitions", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ currentStage: "nonexistent" }) as never,
      );

      await expect(engine.evaluateStage("agent_1")).rejects.toThrow(
        'Stage "nonexistent" not found in workflow template',
      );
    });
  });

  describe("advanceStage", () => {
    it("advances to onComplete stage on 'complete' outcome", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent() as never,
      );
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(
        makeAgent({ currentStage: "review" }) as never,
      );

      await engine.advanceStage("agent_1", "complete");

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: { currentStage: "review" },
      });
    });

    it("advances to onReject stage on 'reject' outcome", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ currentStage: "review" }) as never,
      );
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(
        makeAgent({ currentStage: "research" }) as never,
      );

      await engine.advanceStage("agent_1", "reject");

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: { currentStage: "research" },
      });
    });

    it("transitions agent to COMPLETED when onComplete is null", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ currentStage: "publish" }) as never,
      );
      vi.mocked(mockLifecycle.transition).mockResolvedValue({} as never);

      await engine.advanceStage("agent_1", "complete");

      expect(mockLifecycle.transition).toHaveBeenCalledWith(
        "agent_1",
        "COMPLETED",
        "system",
      );
    });

    it("throws when currentStage is not set", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ currentStage: null }) as never,
      );

      await expect(engine.advanceStage("agent_1", "complete")).rejects.toThrow(
        "Agent has no current stage",
      );
    });
  });

  describe("isComplete", () => {
    it("returns true when agent state is COMPLETED", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ state: "COMPLETED" }) as never,
      );

      const result = await engine.isComplete("agent_1");

      expect(result).toBe(true);
    });

    it("returns true when agent state is ARCHIVED", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ state: "ARCHIVED" }) as never,
      );

      const result = await engine.isComplete("agent_1");

      expect(result).toBe(true);
    });

    it("returns false when agent state is RUNNING", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(
        makeAgent({ state: "RUNNING" }) as never,
      );

      const result = await engine.isComplete("agent_1");

      expect(result).toBe(false);
    });
  });
});
