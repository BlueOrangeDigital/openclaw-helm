import { describe, it, expect, vi, beforeEach } from "vitest";
import { AgentLifecycleService } from "./agent-lifecycle";
import type { PrismaClient, AgentInstance } from "@prisma/client";
import { AgentState, Prisma } from "@prisma/client";

const mockPrisma = {
  agentInstance: {
    findUniqueOrThrow: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn((fn: (tx: unknown) => Promise<unknown>) =>
    fn(mockPrisma)
  ),
} as unknown as PrismaClient;

const mockAgent: AgentInstance = {
  id: "agent_1",
  personaId: "persona_1",
  workflowTemplateId: "wf_1",
  workflowVersion: 1,
  state: AgentState.CREATED,
  currentStage: null,
  stageContext: {},
  costBudget: new Prisma.Decimal(10),
  costSpent: new Prisma.Decimal(0),
  costWarningThreshold: new Prisma.Decimal(75),
  costPauseThreshold: new Prisma.Decimal(100),
  costWarningNotifiedAt: null,
  pollingIntervalMin: 30,
  lastActivityAt: null,
  slackThreadTs: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("AgentLifecycleService", () => {
  let service: AgentLifecycleService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AgentLifecycleService(mockPrisma);
  });

  describe("transition", () => {
    it("allows CREATED -> RUNNING", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(mockAgent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({
        ...mockAgent,
        state: AgentState.RUNNING,
      });

      const result = await service.transition("agent_1", AgentState.RUNNING, "user_1");
      expect(result.state).toBe(AgentState.RUNNING);
    });

    it("rejects CREATED -> COMPLETED", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(mockAgent);

      await expect(
        service.transition("agent_1", AgentState.COMPLETED, "user_1")
      ).rejects.toThrow("Invalid state transition");
    });

    it("allows RUNNING -> BLOCKED", async () => {
      const runningAgent = { ...mockAgent, state: AgentState.RUNNING };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(runningAgent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({
        ...runningAgent,
        state: AgentState.BLOCKED,
      });

      const result = await service.transition("agent_1", AgentState.BLOCKED, "system");
      expect(result.state).toBe(AgentState.BLOCKED);
    });

    it("allows RUNNING -> PAUSED", async () => {
      const runningAgent = { ...mockAgent, state: AgentState.RUNNING };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(runningAgent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({
        ...runningAgent,
        state: AgentState.PAUSED,
      });

      const result = await service.transition("agent_1", AgentState.PAUSED, "user_1");
      expect(result.state).toBe(AgentState.PAUSED);
    });

    it("allows FAILED -> RUNNING (retry)", async () => {
      const failedAgent = { ...mockAgent, state: AgentState.FAILED };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(failedAgent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({
        ...failedAgent,
        state: AgentState.RUNNING,
      });

      const result = await service.transition("agent_1", AgentState.RUNNING, "user_1");
      expect(result.state).toBe(AgentState.RUNNING);
    });

    it("allows CREATED -> ARCHIVED", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(mockAgent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({
        ...mockAgent,
        state: AgentState.ARCHIVED,
      });

      const result = await service.transition("agent_1", AgentState.ARCHIVED, "user_1");
      expect(result.state).toBe(AgentState.ARCHIVED);
    });

    it("rejects ARCHIVED -> RUNNING (terminal state)", async () => {
      const archivedAgent = { ...mockAgent, state: AgentState.ARCHIVED };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(archivedAgent);

      await expect(
        service.transition("agent_1", AgentState.RUNNING, "user_1")
      ).rejects.toThrow("Invalid state transition");
    });

    it("creates an audit log entry on successful transition", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(mockAgent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({
        ...mockAgent,
        state: AgentState.RUNNING,
      });

      await service.transition("agent_1", AgentState.RUNNING, "user_1");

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

    it("uses AGENT actor type for agent actors", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(mockAgent);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({
        ...mockAgent,
        state: AgentState.RUNNING,
      });

      await service.transition("agent_1", AgentState.RUNNING, "agent_99");

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorType: "AGENT",
          actorId: "agent_99",
        }),
      });
    });
  });
});
