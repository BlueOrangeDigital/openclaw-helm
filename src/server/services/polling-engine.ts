import { Queue, Worker } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import type { AgentExecutor } from "./agent-executor";
import type { ApprovalService } from "./approval";
import type { SlackAdapter } from "../integrations/slack/adapter";

export class PollingEngine {
  private readonly queue: Queue;
  private worker: Worker | null = null;

  constructor(
    private readonly connection: ConnectionOptions,
    private readonly executor: AgentExecutor,
    private readonly approvalService: ApprovalService,
    private readonly slack?: SlackAdapter,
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

  private async processEscalation(approvalId: string): Promise<void> {
    await this.approvalService.escalate(approvalId);
  }
}
