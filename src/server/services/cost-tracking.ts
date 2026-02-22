import type { PrismaClient } from "@prisma/client";
import { AgentState, Prisma } from "@prisma/client";
import { AgentLifecycleService } from "./agent-lifecycle";
import type { SlackAdapter } from "../integrations/slack/adapter";
import { eventEmitter } from "./event-emitter";
import type { CostQueryInput } from "@/lib/validation";
import { prisma } from "@/server/db/client";

export type BudgetStatus = "ok" | "warning" | "exceeded";

export interface CostEventMetadata {
  userId: string;
  workflowTemplateId: string;
  stageName?: string;
  inputTokens: number;
  outputTokens: number;
  model?: string;
}

export interface AgentCostBreakdown {
  budget: Prisma.Decimal;
  spent: Prisma.Decimal;
  percentage: number;
}

export interface TimeSeriesBucket {
  date: string;
  cost: number;
  tokens: number;
}

export interface TimeSeriesResult {
  series: TimeSeriesBucket[];
  total: { cost: number; tokens: number };
}

interface BudgetCheckFields {
  id: string;
  costSpent: Prisma.Decimal;
  costBudget: Prisma.Decimal;
  costWarningThreshold: Prisma.Decimal;
  costPauseThreshold: Prisma.Decimal;
  costWarningNotifiedAt: Date | null;
}

export class CostTrackingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly lifecycle: AgentLifecycleService,
    private readonly slack?: SlackAdapter,
  ) {}

  async recordUsage(
    agentId: string,
    cost: number,
    metadata: CostEventMetadata,
  ): Promise<void> {
    const agent = await this.prisma.agentInstance.update({
      where: { id: agentId },
      data: {
        costSpent: { increment: new Prisma.Decimal(cost) },
      },
      select: {
        id: true,
        costSpent: true,
        costBudget: true,
        costWarningThreshold: true,
        costPauseThreshold: true,
        costWarningNotifiedAt: true,
      },
    });

    await this.prisma.costEvent.create({
      data: {
        agentInstanceId: agentId,
        userId: metadata.userId,
        workflowTemplateId: metadata.workflowTemplateId,
        stageName: metadata.stageName,
        inputTokens: metadata.inputTokens,
        outputTokens: metadata.outputTokens,
        cost: new Prisma.Decimal(cost),
        model: metadata.model ?? "claude-sonnet-4-20250514",
      },
    });

    const status = this.checkBudget(agent);
    if (status === "exceeded" || (status === "warning" && !agent.costWarningNotifiedAt)) {
      const agentWithPersona = await this.prisma.agentInstance.findUniqueOrThrow({
        where: { id: agentId },
        select: { persona: { select: { name: true, slackChannelId: true } } },
      });
      const agentName = agentWithPersona.persona.name;
      const channelId = agentWithPersona.persona.slackChannelId;

      if (status === "exceeded") {
        await this.autoPause(agentId, agent, agentName, channelId);
      } else {
        await this.sendWarning(agentId, agent, agentName, channelId);
      }
    }
  }

  checkBudget(agent: BudgetCheckFields): BudgetStatus {
    const spent = new Prisma.Decimal(agent.costSpent.toString());
    const budget = new Prisma.Decimal(agent.costBudget.toString());
    const percentage = budget.isZero()
      ? 100
      : spent.div(budget).mul(100).toNumber();

    const pauseThreshold = Number(agent.costPauseThreshold);
    const warningThreshold = Number(agent.costWarningThreshold);

    if (percentage >= pauseThreshold) return "exceeded";
    if (percentage >= warningThreshold) return "warning";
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

  async getTimeSeries(
    filters: CostQueryInput,
    ownerUserId?: string,
  ): Promise<TimeSeriesResult> {
    const where = this.buildWhereClause(filters, ownerUserId);

    const events = await this.prisma.costEvent.findMany({
      where,
      select: {
        cost: true,
        inputTokens: true,
        outputTokens: true,
        timestamp: true,
      },
      orderBy: { timestamp: "asc" },
    });

    const bucketMap = new Map<string, { cost: number; tokens: number }>();
    for (const event of events) {
      const key = this.bucketKey(event.timestamp, filters.period ?? "day");
      const existing = bucketMap.get(key) ?? { cost: 0, tokens: 0 };
      existing.cost += Number(event.cost);
      existing.tokens += event.inputTokens + event.outputTokens;
      bucketMap.set(key, existing);
    }

    const series = Array.from(bucketMap.entries()).map(([date, data]) => ({
      date,
      cost: Math.round(data.cost * 1000000) / 1000000,
      tokens: data.tokens,
    }));

    const total = {
      cost: series.reduce((sum, b) => sum + b.cost, 0),
      tokens: series.reduce((sum, b) => sum + b.tokens, 0),
    };

    return { series, total };
  }

  async getAggregate(
    filters: CostQueryInput,
    ownerUserId?: string,
  ): Promise<{ totalCost: number; totalTokens: number; eventCount: number }> {
    const where = this.buildWhereClause(filters, ownerUserId);

    const result = await this.prisma.costEvent.aggregate({
      where,
      _sum: { cost: true, inputTokens: true, outputTokens: true },
      _count: { _all: true },
    });

    return {
      totalCost: Number(result._sum.cost ?? 0),
      totalTokens: (result._sum.inputTokens ?? 0) + (result._sum.outputTokens ?? 0),
      eventCount: result._count._all,
    };
  }

  async getUserCosts(dateRange?: { from?: string; to?: string }) {
    const where: Record<string, unknown> = {};
    if (dateRange?.from) where.timestamp = { gte: new Date(dateRange.from) };
    if (dateRange?.to) {
      where.timestamp = { ...(where.timestamp as object ?? {}), lte: new Date(dateRange.to) };
    }

    const grouped = await this.prisma.costEvent.groupBy({
      by: ["userId"],
      where,
      _sum: { cost: true },
      _count: { _all: true },
    });

    const userIds = grouped.map((g) => g.userId);
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true },
    });
    const userMap = new Map(users.map((u) => [u.id, u.name]));

    const userCosts = await Promise.all(
      grouped.map(async (g) => {
        const agentCount = await this.prisma.agentInstance.count({
          where: { persona: { ownerUserId: g.userId } },
        });
        const totalCost = Number(g._sum.cost ?? 0);
        return {
          userId: g.userId,
          name: userMap.get(g.userId) ?? "Unknown",
          totalCost,
          agentCount,
          avgCostPerAgent: agentCount > 0 ? totalCost / agentCount : 0,
        };
      }),
    );

    return userCosts;
  }

  async getTeamCosts(dateRange?: { from?: string; to?: string }) {
    const userCosts = await this.getUserCosts(dateRange);

    const totalCost = userCosts.reduce((sum, u) => sum + u.totalCost, 0);
    const totalAgents = userCosts.reduce((sum, u) => sum + u.agentCount, 0);

    const aggregate = await this.getAggregate({
      period: "day",
      from: dateRange?.from,
      to: dateRange?.to,
    });

    return {
      users: userCosts,
      teamTotal: {
        cost: totalCost,
        tokens: aggregate.totalTokens,
        activeAgents: totalAgents,
      },
    };
  }

  private buildWhereClause(filters: CostQueryInput, ownerUserId?: string) {
    const where: Record<string, unknown> = {};
    if (filters.agentId) where.agentInstanceId = filters.agentId;
    if (filters.userId) where.userId = filters.userId;
    if (filters.workflowTemplateId) where.workflowTemplateId = filters.workflowTemplateId;
    if (filters.from) where.timestamp = { gte: new Date(filters.from) };
    if (filters.to) {
      where.timestamp = { ...(where.timestamp as object ?? {}), lte: new Date(filters.to) };
    }
    if (ownerUserId) where.agentInstance = { persona: { ownerUserId } };
    return where;
  }

  private bucketKey(date: Date, period: string): string {
    const d = new Date(date);
    if (period === "day") return d.toISOString().slice(0, 10);
    if (period === "week") {
      const day = d.getDay();
      const diff = d.getDate() - day + (day === 0 ? -6 : 1);
      return new Date(d.setDate(diff)).toISOString().slice(0, 10);
    }
    return d.toISOString().slice(0, 7);
  }

  private async autoPause(
    agentId: string,
    agent: BudgetCheckFields,
    agentName: string,
    channelId: string | null,
  ): Promise<void> {
    await this.lifecycle.transition(agentId, AgentState.PAUSED, "system");

    eventEmitter.emit("costs", {
      type: "cost_alert",
      data: {
        agentId,
        agentName,
        alertLevel: "exceeded",
        budgetUtilization: Number(agent.costSpent) / Number(agent.costBudget) * 100,
        costSpent: Number(agent.costSpent),
        costBudget: Number(agent.costBudget),
      },
      timestamp: new Date().toISOString(),
    });

    if (this.slack && channelId) {
      await this.slack.callTool("postMessage", {
        channel: channelId,
        text: `Agent ${agentName} has been auto-paused: budget exceeded (${Number(agent.costSpent).toFixed(2)}/${Number(agent.costBudget).toFixed(2)}). Review and adjust the budget to resume.`,
      });
    }
  }

  private async sendWarning(
    agentId: string,
    agent: BudgetCheckFields,
    agentName: string,
    channelId: string | null,
  ): Promise<void> {
    const percentage = Number(agent.costSpent) / Number(agent.costBudget) * 100;

    await this.prisma.agentInstance.update({
      where: { id: agentId },
      data: { costWarningNotifiedAt: new Date() },
    });

    eventEmitter.emit("costs", {
      type: "cost_alert",
      data: {
        agentId,
        agentName,
        alertLevel: "warning",
        budgetUtilization: percentage,
        costSpent: Number(agent.costSpent),
        costBudget: Number(agent.costBudget),
      },
      timestamp: new Date().toISOString(),
    });

    if (this.slack && channelId) {
      await this.slack.callTool("postMessage", {
        channel: channelId,
        text: `Warning: Agent ${agentName} has used ${percentage.toFixed(0)}% of its $${Number(agent.costBudget).toFixed(2)} budget ($${Number(agent.costSpent).toFixed(2)} spent).`,
      });
    }
  }
}

export const costTrackingService = new CostTrackingService(
  prisma,
  new AgentLifecycleService(prisma),
);
