import type { PrismaClient, ApprovalRequest, ApprovalStatus, Prisma } from "@prisma/client";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { CreateApprovalInput } from "@/lib/validation";

export class ApprovalService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly lifecycle: AgentLifecycleService,
  ) {}

  async create(input: CreateApprovalInput): Promise<ApprovalRequest> {
    const approval = await this.prisma.approvalRequest.create({
      data: {
        agentInstanceId: input.agentInstanceId,
        stageName: input.stageName,
        approvalType: input.approvalType,
        payload: input.payload as Prisma.InputJsonValue,
        approverUserId: input.approverUserId,
      },
    });

    await this.lifecycle.transition(input.agentInstanceId, "BLOCKED" as never, "system");

    return approval;
  }

  async resolve(
    approvalId: string,
    status: "APPROVED" | "REJECTED",
    userId: string,
    isAdmin = false,
  ): Promise<ApprovalRequest> {
    const approval = await this.prisma.approvalRequest.findUniqueOrThrow({
      where: { id: approvalId },
    });

    if (!isAdmin && approval.approverUserId !== userId) {
      throw new Error(
        `User ${userId} is not authorized to resolve this approval`,
      );
    }

    const updated = await this.prisma.approvalRequest.update({
      where: { id: approvalId },
      data: {
        status,
        resolvedById: userId,
        resolvedAt: new Date(),
      },
    });

    await this.lifecycle.transition(approval.agentInstanceId, "RUNNING" as never, userId);

    return updated;
  }

  async escalate(approvalId: string): Promise<ApprovalRequest> {
    const approval = await this.prisma.approvalRequest.findUniqueOrThrow({
      where: { id: approvalId },
    });

    const newCount = approval.escalationCount + 1;
    const data: { escalationCount: number; status?: ApprovalStatus } = {
      escalationCount: newCount,
    };

    if (newCount >= 2) {
      data.status = "ESCALATED" as ApprovalStatus;
    }

    return this.prisma.approvalRequest.update({
      where: { id: approvalId },
      data,
    });
  }

  async findPending(userId: string): Promise<ApprovalRequest[]> {
    return this.prisma.approvalRequest.findMany({
      where: {
        approverUserId: userId,
        status: "PENDING" as ApprovalStatus,
      },
      orderBy: { createdAt: "asc" },
    });
  }

  async findByAgent(agentInstanceId: string): Promise<ApprovalRequest[]> {
    return this.prisma.approvalRequest.findMany({
      where: { agentInstanceId },
      orderBy: { createdAt: "desc" },
    });
  }
}
