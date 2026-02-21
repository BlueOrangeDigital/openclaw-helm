import { describe, it, expect, vi, beforeEach } from "vitest";
import { AgentLifecycleService } from "@/server/services/agent-lifecycle";
import { CostTrackingService } from "@/server/services/cost-tracking";
import type { PrismaClient, AgentInstance } from "@prisma/client";
import { AgentState, Prisma } from "@prisma/client";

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

function makeAgent(overrides: Partial<AgentInstance> = {}): AgentInstance {
  return {
    id: "agent_1",
    personaId: "persona_1",
    workflowTemplateId: "wf_1",
    workflowVersion: 1,
    state: AgentState.CREATED,
    currentStage: null,
    stageContext: {},
    costBudget: new Prisma.Decimal(10),
    costSpent: new Prisma.Decimal(0),
    pollingIntervalMin: 30,
    lastActivityAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe("Agent Lifecycle Integration", () => {
  let mockPrisma: PrismaClient;
  let lifecycleService: AgentLifecycleService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma = createMockPrisma();
    lifecycleService = new AgentLifecycleService(mockPrisma);
  });

  describe("create and start agent", () => {
    it("transitions agent to RUNNING and creates audit log", async () => {
      const agent = makeAgent({ state: AgentState.CREATED });
      const updatedAgent = makeAgent({ state: AgentState.RUNNING });

      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(updatedAgent);

      const result = await lifecycleService.transition("agent_1", AgentState.RUNNING, "user_1");

      expect(result.state).toBe(AgentState.RUNNING);
      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: {
          state: AgentState.RUNNING,
          lastActivityAt: expect.any(Date),
        },
      });
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorType: "USER",
          actorId: "user_1",
          action: "STATE_TRANSITION",
          resourceType: "AgentInstance",
          resourceId: "agent_1",
          details: { from: AgentState.CREATED, to: AgentState.RUNNING },
          outcome: "SUCCESS",
          agentInstanceId: "agent_1",
        }),
      });
    });
  });

  describe("pause and resume", () => {
    it("transitions RUNNING -> PAUSED -> RUNNING with audit logs", async () => {
      const runningAgent = makeAgent({ state: AgentState.RUNNING });
      const pausedAgent = makeAgent({ state: AgentState.PAUSED });
      const resumedAgent = makeAgent({ state: AgentState.RUNNING });

      // RUNNING -> PAUSED
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(runningAgent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(pausedAgent);

      const paused = await lifecycleService.transition("agent_1", AgentState.PAUSED, "user_1");
      expect(paused.state).toBe(AgentState.PAUSED);
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          details: { from: AgentState.RUNNING, to: AgentState.PAUSED },
        }),
      });

      // PAUSED -> RUNNING
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(pausedAgent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(resumedAgent);

      const resumed = await lifecycleService.transition("agent_1", AgentState.RUNNING, "user_1");
      expect(resumed.state).toBe(AgentState.RUNNING);
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          details: { from: AgentState.PAUSED, to: AgentState.RUNNING },
        }),
      });

      // Both transitions should have created audit logs
      expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(2);
    });
  });

  describe("invalid transitions rejected", () => {
    it("rejects CREATED -> COMPLETED", async () => {
      const agent = makeAgent({ state: AgentState.CREATED });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);

      await expect(
        lifecycleService.transition("agent_1", AgentState.COMPLETED, "user_1"),
      ).rejects.toThrow("Invalid state transition: CREATED -> COMPLETED");
    });
  });

  describe("budget exhaustion auto-pause", () => {
    it("auto-pauses agent when cost exceeds budget", async () => {
      const nearBudgetAgent = makeAgent({
        state: AgentState.RUNNING,
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(9.5),
      });

      // After recording usage, costSpent will be 10.5 (exceeds budget of 10)
      const afterRecordAgent = makeAgent({
        state: AgentState.RUNNING,
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10.5),
      });

      const pausedAgent = makeAgent({
        state: AgentState.PAUSED,
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10.5),
      });

      // recordUsage calls update (increment), then checkBudget calls findUniqueOrThrow
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(afterRecordAgent);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow)
        .mockResolvedValueOnce(afterRecordAgent)  // checkBudget
        .mockResolvedValueOnce(afterRecordAgent);  // autoPause -> transition -> findUniqueOrThrow

      // For lifecycle.transition's update call inside $transaction
      // The second update call will be from the transition
      vi.mocked(mockPrisma.agentInstance.update)
        .mockResolvedValueOnce(afterRecordAgent)  // recordUsage increment
        .mockResolvedValueOnce(pausedAgent);       // transition update

      const costService = new CostTrackingService(mockPrisma, lifecycleService);

      await costService.recordUsage("agent_1", 1000, 1);

      // Verify the lifecycle transition was triggered via $transaction
      expect(mockPrisma.$transaction).toHaveBeenCalled();
      // Verify agent was updated to PAUSED state
      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: {
          state: AgentState.PAUSED,
          lastActivityAt: expect.any(Date),
        },
      });
    });
  });
});
