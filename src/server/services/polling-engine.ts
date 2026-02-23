import { Queue, Worker } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import type { AgentExecutor } from "./agent-executor";
import type { ApprovalService } from "./approval";
import type { NotificationService } from "./notification-service";
import type { SlackAdapter } from "../integrations/slack/adapter";

const ESCALATION_DELAY_MS = 15 * 60 * 1000;

export class PollingEngine {
  private readonly queue: Queue;
  private worker: Worker | null = null;

  constructor(
    private readonly connection: ConnectionOptions,
    private readonly executor: AgentExecutor,
    private readonly approvalService: ApprovalService,
    private readonly slack?: SlackAdapter,
    private readonly notificationService?: NotificationService,
  ) {
    this.queue = new Queue("agent-wake-ups", { connection });
  }

  async scheduleAgent(agentId: string, intervalMin: number): Promise<void> {
    await this.queue.upsertJobScheduler(
      `agent-${agentId}`,
      { every: intervalMin * 60 * 1000 },
      { name: `wake-${agentId}`, data: { agentId, type: "wake-up" } },
    );
  }

  async cancelAgent(agentId: string): Promise<void> {
    await this.queue.removeJobScheduler(`agent-${agentId}`);
  }

  async scheduleEscalationCheck(
    approvalId: string,
    delayMs: number,
  ): Promise<void> {
    await this.queue.add(
      `escalation-${approvalId}`,
      { approvalId, type: "escalation" },
      { delay: delayMs },
    );
  }

  startProcessing(): void {
    this.worker = new Worker(
      "agent-wake-ups",
      async (job) => {
        if (job.data.type === "wake-up") {
          await this.executor.execute(job.data.agentId);
        } else if (job.data.type === "escalation") {
          await this.processEscalation(job.data.approvalId);
        }
      },
      { connection: this.connection },
    );
  }

  async stopProcessing(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
  }

  async close(): Promise<void> {
    await this.stopProcessing();
    await this.queue.close();
  }

  async cancelEscalation(approvalId: string): Promise<void> {
    const jobs = await this.queue.getJobs(["delayed", "waiting"]);
    for (const job of jobs) {
      if (job.data?.approvalId === approvalId && job.data?.type === "escalation") {
        await job.remove();
      }
    }
  }

  private async processEscalation(approvalId: string): Promise<void> {
    // Load the approval to check current state
    const approval = await this.approvalService.findById(approvalId);
    if (!approval) return;

    // Skip if already resolved
    if (approval.status === "APPROVED" || approval.status === "REJECTED" || approval.status === "ESCALATED") {
      return;
    }

    // Increment escalation count
    const updated = await this.approvalService.escalate(approvalId);

    if (updated.escalationCount >= 3) {
      // Final escalation — notify admin, stop re-asking
      if (this.notificationService) {
        await this.notificationService.sendApprovalEscalated(
          updated.agentInstanceId,
          approvalId,
          updated.stageName,
        );
      }
    } else {
      // Send reminder and schedule next check
      if (this.notificationService) {
        await this.notificationService.sendApprovalReminder(
          updated.agentInstanceId,
          approvalId,
          updated.stageName,
          updated.escalationCount,
        );
      }
      await this.scheduleEscalationCheck(approvalId, ESCALATION_DELAY_MS);
    }
  }
}
