import type { PrismaClient } from "@prisma/client";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { NotificationService } from "./notification-service";

export class CrashRecoveryService {
  private static readonly MAX_RETRIES = 3;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly lifecycle: AgentLifecycleService,
    private readonly notifications: NotificationService,
  ) {}

  async handleFailure(agentId: string, error: Error): Promise<void> {
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
    });

    // Get current retry count from stageContext
    const context = (agent.stageContext as Record<string, unknown>) ?? {};
    const retryCount = (context.retryCount as number) ?? 0;

    if (retryCount < CrashRecoveryService.MAX_RETRIES) {
      // Increment retry count
      await this.prisma.agentInstance.update({
        where: { id: agentId },
        data: {
          stageContext: { ...context, retryCount: retryCount + 1, lastError: error.message },
        },
      });

      // Log the retry
      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "RETRY_ATTEMPT",
          resourceType: "AgentInstance",
          resourceId: agentId,
          details: { attempt: retryCount + 1, error: error.message },
          outcome: "RETRY",
          agentInstanceId: agentId,
        },
      });

      return; // Will be retried by the polling engine
    }

    // Max retries exhausted — transition to FAILED
    await this.lifecycle.transition(agentId, "FAILED" as never, "system");

    // Notify owner
    await this.notifications.sendStageCompletion(
      agentId,
      agent.currentStage ?? "unknown",
      `Agent failed after ${CrashRecoveryService.MAX_RETRIES} retries: ${error.message}`,
    );

    // Log failure
    await this.prisma.auditLog.create({
      data: {
        actorType: "SYSTEM",
        actorId: "system",
        action: "MAX_RETRIES_EXCEEDED",
        resourceType: "AgentInstance",
        resourceId: agentId,
        details: { retries: CrashRecoveryService.MAX_RETRIES, error: error.message },
        outcome: "FAILURE",
        agentInstanceId: agentId,
      },
    });
  }

  async retryFromCheckpoint(agentId: string): Promise<void> {
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
    });

    if (agent.state !== "FAILED") {
      throw new Error(`Cannot retry agent in ${agent.state} state`);
    }

    // Reset retry count
    const context = (agent.stageContext as Record<string, unknown>) ?? {};
    await this.prisma.agentInstance.update({
      where: { id: agentId },
      data: {
        stageContext: { ...context, retryCount: 0, lastError: null },
      },
    });

    // Transition back to RUNNING
    await this.lifecycle.transition(agentId, "RUNNING" as never, "system");

    // Log recovery
    await this.prisma.auditLog.create({
      data: {
        actorType: "SYSTEM",
        actorId: "system",
        action: "RETRY_FROM_CHECKPOINT",
        resourceType: "AgentInstance",
        resourceId: agentId,
        details: { stage: agent.currentStage },
        outcome: "SUCCESS",
        agentInstanceId: agentId,
      },
    });
  }
}
