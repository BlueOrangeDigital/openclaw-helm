import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApprovalService } from "@/server/services/approval";
import { AgentLifecycleService } from "@/server/services/agent-lifecycle";
import type { PrismaClient, ApprovalRequest } from "@prisma/client";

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

function makeApproval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    id: "approval_1",
    agentInstanceId: "agent_1",
    stageName: "review",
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

describe("Approval Flow Integration", () => {
  let mockPrisma: PrismaClient;
  let lifecycleService: AgentLifecycleService;
  let approvalService: ApprovalService;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma = createMockPrisma();
    lifecycleService = new AgentLifecycleService(mockPrisma);
    approvalService = new ApprovalService(mockPrisma, lifecycleService);
  });

  describe("create approval blocks agent", () => {
    it("creates approval and transitions agent to BLOCKED", async () => {
      const approval = makeApproval();
      vi.mocked(mockPrisma.approvalRequest.create).mockResolvedValue(approval);

      // lifecycle.transition will find a RUNNING agent and update to BLOCKED
      const runningAgent = {
        id: "agent_1",
        state: "RUNNING",
      };
      const blockedAgent = {
        id: "agent_1",
        state: "BLOCKED",
      };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(runningAgent as any);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(blockedAgent as any);

      await approvalService.create({
        agentInstanceId: "agent_1",
        stageName: "review",
        approvalType: "BINARY",
        payload: {},
        approverUserId: "user_1",
      });

      // Verify approval was created
      expect(mockPrisma.approvalRequest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          agentInstanceId: "agent_1",
          stageName: "review",
          approvalType: "BINARY",
        }),
      });

      // Verify agent was transitioned to BLOCKED
      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: {
          state: "BLOCKED",
          lastActivityAt: expect.any(Date),
        },
      });

      // Verify audit log was created for the state transition
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "STATE_TRANSITION",
          details: { from: "RUNNING", to: "BLOCKED" },
        }),
      });
    });
  });

  describe("resolve approval unblocks agent", () => {
    it("resolves approval and transitions agent to RUNNING", async () => {
      const pendingApproval = makeApproval({
        id: "approval_1",
        agentInstanceId: "agent_1",
        approverUserId: "user_1",
        status: "PENDING" as any,
      });
      const resolvedApproval = makeApproval({
        id: "approval_1",
        status: "APPROVED" as any,
        resolvedById: "user_1",
        resolvedAt: new Date(),
      });

      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(pendingApproval);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue(resolvedApproval);

      // lifecycle.transition will find a BLOCKED agent and update to RUNNING
      const blockedAgent = {
        id: "agent_1",
        state: "BLOCKED",
      };
      const runningAgent = {
        id: "agent_1",
        state: "RUNNING",
      };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(blockedAgent as any);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(runningAgent as any);

      await approvalService.resolve("approval_1", "APPROVED", "user_1");

      // Verify approval was updated
      expect(mockPrisma.approvalRequest.update).toHaveBeenCalledWith({
        where: { id: "approval_1" },
        data: expect.objectContaining({
          status: "APPROVED",
          resolvedById: "user_1",
          resolvedAt: expect.any(Date),
        }),
      });

      // Verify agent was transitioned to RUNNING
      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: {
          state: "RUNNING",
          lastActivityAt: expect.any(Date),
        },
      });
    });
  });

  describe("escalation flow", () => {
    it("escalates through reminders (count 1, 2 still PENDING), then escalates at count=3", async () => {
      const approval = makeApproval({ escalationCount: 0 });
      const escalatedOnce = makeApproval({ escalationCount: 1, status: "PENDING" as any });
      const escalatedTwice = makeApproval({ escalationCount: 2, status: "PENDING" as any });
      const escalatedThrice = makeApproval({ escalationCount: 3, status: "ESCALATED" as any });

      // First escalation: count 0 -> 1, still PENDING
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValueOnce(approval);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValueOnce(escalatedOnce);

      const first = await approvalService.escalate("approval_1");
      expect(first.escalationCount).toBe(1);
      expect(first.status).toBe("PENDING");

      // Verify first update had no status change
      expect(mockPrisma.approvalRequest.update).toHaveBeenCalledWith({
        where: { id: "approval_1" },
        data: { escalationCount: 1 },
      });

      // Second escalation: count 1 -> 2, still PENDING
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValueOnce(escalatedOnce);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValueOnce(escalatedTwice);

      const second = await approvalService.escalate("approval_1");
      expect(second.escalationCount).toBe(2);
      expect(second.status).toBe("PENDING");

      // Verify second update had no status change
      expect(mockPrisma.approvalRequest.update).toHaveBeenCalledWith({
        where: { id: "approval_1" },
        data: { escalationCount: 2 },
      });

      // Third escalation: count 2 -> 3, status -> ESCALATED
      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValueOnce(escalatedTwice);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValueOnce(escalatedThrice);

      const third = await approvalService.escalate("approval_1");
      expect(third.escalationCount).toBe(3);
      expect(third.status).toBe("ESCALATED");

      // Verify third update includes status change
      expect(mockPrisma.approvalRequest.update).toHaveBeenCalledWith({
        where: { id: "approval_1" },
        data: { escalationCount: 3, status: "ESCALATED" },
      });
    });
  });

  describe("unauthorized resolve rejected", () => {
    it("rejects resolve from non-approver non-admin user", async () => {
      const approval = makeApproval({
        approverUserId: "user_1",
      });

      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(approval);

      await expect(
        approvalService.resolve("approval_1", "APPROVED", "user_2", false),
      ).rejects.toThrow("User user_2 is not authorized to resolve this approval");

      // Verify no update was attempted
      expect(mockPrisma.approvalRequest.update).not.toHaveBeenCalled();
      // Verify no state transition was attempted
      expect(mockPrisma.agentInstance.update).not.toHaveBeenCalled();
    });

    it("allows admin to resolve even if not the designated approver", async () => {
      const approval = makeApproval({
        approverUserId: "user_1",
      });
      const resolvedApproval = makeApproval({
        status: "APPROVED" as any,
        resolvedById: "admin_user",
      });

      vi.mocked(mockPrisma.approvalRequest.findUniqueOrThrow).mockResolvedValue(approval);
      vi.mocked(mockPrisma.approvalRequest.update).mockResolvedValue(resolvedApproval);

      const blockedAgent = { id: "agent_1", state: "BLOCKED" };
      const runningAgent = { id: "agent_1", state: "RUNNING" };
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(blockedAgent as any);
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(runningAgent as any);

      // isAdmin = true allows any user to resolve
      await expect(
        approvalService.resolve("approval_1", "APPROVED", "admin_user", true),
      ).resolves.not.toThrow();

      expect(mockPrisma.approvalRequest.update).toHaveBeenCalled();
    });
  });
});
