import { describe, it, expect, vi, beforeEach } from "vitest";
import { CrashRecoveryService } from "./crash-recovery";
import type { PrismaClient, AgentInstance } from "@prisma/client";
import { AgentState, Prisma } from "@prisma/client";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { NotificationService } from "./notification-service";

const mockPrisma = {
  agentInstance: {
    findUniqueOrThrow: vi.fn(),
    update: vi.fn(),
  },
  auditLog: { create: vi.fn() },
} as unknown as PrismaClient;

const mockLifecycle = {
  transition: vi.fn(),
} as unknown as AgentLifecycleService;

const mockNotifications = {
  sendStageCompletion: vi.fn(),
} as unknown as NotificationService;

const mockAgent: AgentInstance = {
  id: "agent_1",
  personaId: "persona_1",
  workflowTemplateId: "wf_1",
  workflowVersion: 1,
  state: AgentState.RUNNING,
  currentStage: "stage_1",
  stageContext: { retryCount: 0 },
  costBudget: new Prisma.Decimal("10.0"),
  costSpent: new Prisma.Decimal("0.0"),
  costWarningThreshold: new Prisma.Decimal("75.0"),
  costPauseThreshold: new Prisma.Decimal("100.0"),
  costWarningNotifiedAt: null,
  pollingIntervalMin: 30,
  lastActivityAt: null,
  slackThreadTs: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("CrashRecoveryService", () => {
  let service: CrashRecoveryService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CrashRecoveryService(mockPrisma, mockLifecycle, mockNotifications);
  });

  describe("handleFailure", () => {
    it("increments retry count when under max (retryCount 0 → 1)", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(mockAgent);

      await service.handleFailure("agent_1", new Error("something broke"));

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: {
          stageContext: { retryCount: 1, lastError: "something broke" },
        },
      });
    });

    it("increments retry count on second failure (retryCount 1 → 2)", async () => {
      const agentWithRetry = {
        ...mockAgent,
        stageContext: { retryCount: 1 },
      };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agentWithRetry);

      await service.handleFailure("agent_1", new Error("failed again"));

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: {
          stageContext: { retryCount: 2, lastError: "failed again" },
        },
      });
    });

    it("transitions to FAILED after 3 retries and sends notification", async () => {
      const agentMaxRetries = {
        ...mockAgent,
        stageContext: { retryCount: 3 },
      };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agentMaxRetries);

      await service.handleFailure("agent_1", new Error("final failure"));

      expect(mockLifecycle.transition).toHaveBeenCalledWith("agent_1", "FAILED", "system");
      expect(mockNotifications.sendStageCompletion).toHaveBeenCalledWith(
        "agent_1",
        "stage_1",
        "Agent failed after 3 retries: final failure",
      );
    });

    it("creates RETRY_ATTEMPT audit log on retry", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(mockAgent);

      await service.handleFailure("agent_1", new Error("oops"));

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "RETRY_ATTEMPT",
          resourceType: "AgentInstance",
          resourceId: "agent_1",
          details: { attempt: 1, error: "oops" },
          outcome: "RETRY",
          agentInstanceId: "agent_1",
        },
      });
    });

    it("creates MAX_RETRIES_EXCEEDED audit log on final failure", async () => {
      const agentMaxRetries = {
        ...mockAgent,
        stageContext: { retryCount: 3 },
      };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agentMaxRetries);

      await service.handleFailure("agent_1", new Error("done"));

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "MAX_RETRIES_EXCEEDED",
          resourceType: "AgentInstance",
          resourceId: "agent_1",
          details: { retries: 3, error: "done" },
          outcome: "FAILURE",
          agentInstanceId: "agent_1",
        },
      });
    });
  });

  describe("retryFromCheckpoint", () => {
    it("resets retry count and transitions to RUNNING", async () => {
      const failedAgent = {
        ...mockAgent,
        state: AgentState.FAILED,
        stageContext: { retryCount: 3, lastError: "some error" },
      };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(failedAgent);

      await service.retryFromCheckpoint("agent_1");

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: {
          stageContext: { retryCount: 0, lastError: null },
        },
      });
      expect(mockLifecycle.transition).toHaveBeenCalledWith("agent_1", "RUNNING", "system");
    });

    it("throws if agent is not in FAILED state", async () => {
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(mockAgent);

      await expect(service.retryFromCheckpoint("agent_1")).rejects.toThrow(
        "Cannot retry agent in RUNNING state",
      );
    });

    it("creates RETRY_FROM_CHECKPOINT audit log", async () => {
      const failedAgent = {
        ...mockAgent,
        state: AgentState.FAILED,
        stageContext: { retryCount: 3 },
      };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(failedAgent);

      await service.retryFromCheckpoint("agent_1");

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "RETRY_FROM_CHECKPOINT",
          resourceType: "AgentInstance",
          resourceId: "agent_1",
          details: { stage: "stage_1" },
          outcome: "SUCCESS",
          agentInstanceId: "agent_1",
        },
      });
    });
  });
});
