import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApprovalService } from "./approval";
import type { PrismaClient, ApprovalRequest } from "@prisma/client";
import { ApprovalStatus, ApprovalType } from "@prisma/client";
import type { AgentLifecycleService } from "./agent-lifecycle";

const mockLifecycle: AgentLifecycleService = {
  transition: vi.fn(),
} as unknown as AgentLifecycleService;

const mockPollingEngine = {
  cancelEscalation: vi.fn(),
};

const mockPrisma = {
  approvalRequest: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    update: vi.fn(),
    findMany: vi.fn(),
  },
} as unknown as PrismaClient;

const baseApproval: ApprovalRequest = {
  id: "apr_1",
  agentInstanceId: "agent_1",
  stageName: "review",
  approvalType: ApprovalType.BINARY,
  payload: {},
  status: ApprovalStatus.PENDING,
  approverUserId: "user_1",
  resolvedById: null,
  resolvedAt: null,
  escalationCount: 0,
  slackMessageTs: null,
  slackChannelId: null,
  createdAt: new Date(),
};

describe("ApprovalService", () => {
  let service: ApprovalService;

  let serviceWithPolling: ApprovalService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPollingEngine.cancelEscalation.mockResolvedValue(undefined);
    service = new ApprovalService(mockPrisma, mockLifecycle);
    serviceWithPolling = new ApprovalService(mockPrisma, mockLifecycle, mockPollingEngine as never);
  });

  describe("create", () => {
    it("creates a PENDING approval and transitions agent to BLOCKED", async () => {
      vi.mocked(mockPrisma.approvalRequest.create).mockResolvedValue(baseApproval);
      vi.mocked(mockLifecycle.transition).mockResolvedValue({} as never);

      const result = await service.create({
        agentInstanceId: "agent_1",
        stageName: "review",
        approvalType: "BINARY",
        payload: {},
        approverUserId: "user_1",
      });

      expect(result.status).toBe(ApprovalStatus.PENDING);
      expect(mockPrisma.approvalRequest.create).toHaveBeenCalledWith({
        data: {
          agentInstanceId: "agent_1",
          stageName: "review",
          approvalType: "BINARY",
          payload: {},
          approverUserId: "user_1",
        },
      });
      expect(mockLifecycle.transition).toHaveBeenCalledWith(
        "agent_1",
        "BLOCKED",
        "system",
      );
    });
  });

  describe("resolve", () => {
    it("marks approval APPROVED when user matches approverUserId", async () => {
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(baseApproval);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue({
        ...baseApproval,
        status: ApprovalStatus.APPROVED,
        resolvedById: "user_1",
        resolvedAt: new Date(),
      });
      vi.mocked(mockLifecycle.transition).mockResolvedValue({} as never);

      const result = await service.resolve("apr_1", "APPROVED", "user_1");

      expect(result.status).toBe(ApprovalStatus.APPROVED);
      expect(mockPrisma.approvalRequest.update).toHaveBeenCalledWith({
        where: { id: "apr_1" },
        data: {
          status: "APPROVED",
          resolvedById: "user_1",
          resolvedAt: expect.any(Date),
        },
      });
      expect(mockLifecycle.transition).toHaveBeenCalledWith(
        "agent_1",
        "RUNNING",
        "user_1",
      );
    });

    it("marks approval REJECTED when user matches approverUserId", async () => {
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(baseApproval);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue({
        ...baseApproval,
        status: ApprovalStatus.REJECTED,
        resolvedById: "user_1",
        resolvedAt: new Date(),
      });
      vi.mocked(mockLifecycle.transition).mockResolvedValue({} as never);

      const result = await service.resolve("apr_1", "REJECTED", "user_1");

      expect(result.status).toBe(ApprovalStatus.REJECTED);
      expect(mockLifecycle.transition).toHaveBeenCalledWith(
        "agent_1",
        "RUNNING",
        "user_1",
      );
    });

    it("allows ADMIN users to resolve any approval", async () => {
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(baseApproval);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue({
        ...baseApproval,
        status: ApprovalStatus.APPROVED,
        resolvedById: "admin_1",
        resolvedAt: new Date(),
      });
      vi.mocked(mockLifecycle.transition).mockResolvedValue({} as never);

      const result = await service.resolve("apr_1", "APPROVED", "admin_1", true);

      expect(result.status).toBe(ApprovalStatus.APPROVED);
    });

    it("rejects resolve when userId does not match approverUserId", async () => {
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(baseApproval);

      await expect(
        service.resolve("apr_1", "APPROVED", "user_other"),
      ).rejects.toThrow("User user_other is not authorized to resolve this approval");
    });
  });

  describe("escalate", () => {
    it("increments escalation count", async () => {
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(baseApproval);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue({
        ...baseApproval,
        escalationCount: 1,
      });

      const result = await service.escalate("apr_1");

      expect(result.escalationCount).toBe(1);
      expect(mockPrisma.approvalRequest.update).toHaveBeenCalledWith({
        where: { id: "apr_1" },
        data: {
          escalationCount: 1,
        },
      });
    });

    it("does not set status to ESCALATED when escalation count is 2 (below threshold)", async () => {
      const onceEscalated = { ...baseApproval, escalationCount: 1 };
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(onceEscalated);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue({
        ...onceEscalated,
        escalationCount: 2,
      });

      const result = await service.escalate("apr_1");

      expect(result.escalationCount).toBe(2);
      expect(mockPrisma.approvalRequest.update).toHaveBeenCalledWith({
        where: { id: "apr_1" },
        data: {
          escalationCount: 2,
        },
      });
    });

    it("sets status to ESCALATED when escalation count reaches 3", async () => {
      const twiceEscalated = { ...baseApproval, escalationCount: 2 };
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(twiceEscalated);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue({
        ...twiceEscalated,
        escalationCount: 3,
        status: ApprovalStatus.ESCALATED,
      });

      const result = await service.escalate("apr_1");

      expect(result.status).toBe(ApprovalStatus.ESCALATED);
      expect(mockPrisma.approvalRequest.update).toHaveBeenCalledWith({
        where: { id: "apr_1" },
        data: {
          escalationCount: 3,
          status: "ESCALATED",
        },
      });
    });

    it("sets status to ESCALATED when escalation count exceeds 3", async () => {
      const thriceEscalated = { ...baseApproval, escalationCount: 3 };
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(thriceEscalated);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue({
        ...thriceEscalated,
        escalationCount: 4,
        status: ApprovalStatus.ESCALATED,
      });

      const result = await service.escalate("apr_1");

      expect(result.status).toBe(ApprovalStatus.ESCALATED);
    });
  });

  describe("findPending", () => {
    it("queries pending approvals for a user", async () => {
      vi.mocked(mockPrisma.approvalRequest.findMany).mockResolvedValue([baseApproval]);

      const result = await service.findPending("user_1");

      expect(result).toHaveLength(1);
      expect(mockPrisma.approvalRequest.findMany).toHaveBeenCalledWith({
        where: {
          approverUserId: "user_1",
          status: "PENDING",
        },
        orderBy: { createdAt: "asc" },
      });
    });
  });

  describe("resolve cancels escalation", () => {
    it("cancels pending escalation jobs when pollingEngine is provided", async () => {
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(baseApproval);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue({
        ...baseApproval,
        status: ApprovalStatus.APPROVED,
        resolvedById: "user_1",
        resolvedAt: new Date(),
      });
      vi.mocked(mockLifecycle.transition).mockResolvedValue({} as never);

      await serviceWithPolling.resolve("apr_1", "APPROVED", "user_1");

      expect(mockPollingEngine.cancelEscalation).toHaveBeenCalledWith("apr_1");
    });

    it("does not call cancelEscalation when pollingEngine is not provided", async () => {
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(baseApproval);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue({
        ...baseApproval,
        status: ApprovalStatus.APPROVED,
        resolvedById: "user_1",
        resolvedAt: new Date(),
      });
      vi.mocked(mockLifecycle.transition).mockResolvedValue({} as never);

      await service.resolve("apr_1", "APPROVED", "user_1");

      expect(mockPollingEngine.cancelEscalation).not.toHaveBeenCalled();
    });
  });

  describe("findById", () => {
    it("returns approval when found", async () => {
      vi.mocked((mockPrisma.approvalRequest as unknown as { findUnique: ReturnType<typeof vi.fn> }).findUnique).mockResolvedValue(baseApproval);

      const result = await service.findById("apr_1");

      expect(result).toEqual(baseApproval);
      expect((mockPrisma.approvalRequest as unknown as { findUnique: ReturnType<typeof vi.fn> }).findUnique).toHaveBeenCalledWith({
        where: { id: "apr_1" },
      });
    });

    it("returns null when not found", async () => {
      vi.mocked((mockPrisma.approvalRequest as unknown as { findUnique: ReturnType<typeof vi.fn> }).findUnique).mockResolvedValue(null);

      const result = await service.findById("nonexistent");

      expect(result).toBeNull();
    });
  });

  describe("findByAgent", () => {
    it("queries approvals for an agent instance", async () => {
      vi.mocked(mockPrisma.approvalRequest.findMany).mockResolvedValue([baseApproval]);

      const result = await service.findByAgent("agent_1");

      expect(result).toHaveLength(1);
      expect(mockPrisma.approvalRequest.findMany).toHaveBeenCalledWith({
        where: { agentInstanceId: "agent_1" },
        orderBy: { createdAt: "desc" },
      });
    });
  });
});
