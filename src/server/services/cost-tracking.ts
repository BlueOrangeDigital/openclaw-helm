import type { PrismaClient } from "@prisma/client";
import { AgentState, Prisma } from "@prisma/client";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { SlackAdapter } from "../integrations/slack/adapter";

export type BudgetStatus = "ok" | "warning" | "exceeded";

export interface AgentCostBreakdown {
  budget: Prisma.Decimal;
  spent: Prisma.Decimal;
  percentage: number;
}

export class CostTrackingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly lifecycle: AgentLifecycleService,
    private readonly slack?: SlackAdapter,
  ) {}

  async recordUsage(agentId: string, _tokens: number, cost: number): Promise<void> {
    await this.prisma.agentInstance.update({
      where: { id: agentId },
      data: {
        costSpent: { increment: new Prisma.Decimal(cost) },
      },
    });

    const status = await this.checkBudget(agentId);
    if (status === "exceeded") {
      await this.autoPause(agentId);
    }
  }

  async checkBudget(agentId: string): Promise<BudgetStatus> {
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
    });

    const spent = new Prisma.Decimal(agent.costSpent.toString());
    const budget = new Prisma.Decimal(agent.costBudget.toString());
    const percentage = budget.isZero()
      ? 100
      : spent.div(budget).mul(100).toNumber();

    if (percentage >= 100) return "exceeded";
    if (percentage >= 75) return "warning";
    return "ok";
  }

  async getAgentCosts(agentId: string): Promise<AgentCostBreakdown> {
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
    });

    const spent = new Prisma.Decimal(agent.costSpent.toString());
    const budget = new Prisma.Decimal(agent.costBudget.toString());
    const percentage = budget.isZero()
      ? 100
      : spent.div(budget).mul(100).toNumber();

    return { budget, spent, percentage };
  }

  private async autoPause(agentId: string): Promise<void> {
    await this.lifecycle.transition(agentId, AgentState.PAUSED, "system");

    if (this.slack) {
      const agentWithPersona = await this.prisma.agentInstance.findUniqueOrThrow({
        where: { id: agentId },
        include: { persona: true },
      });

      const channelId = (agentWithPersona as unknown as { persona: { slackChannelId: string | null } }).persona?.slackChannelId;
      if (channelId) {
        await this.slack.postMessage(
          channelId,
          `Agent ${agentId} has been auto-paused: budget exceeded. Review and adjust the budget to resume.`,
        );
      }
    }
  }
}
