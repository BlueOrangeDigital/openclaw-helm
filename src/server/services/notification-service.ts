import type { PrismaClient } from "@prisma/client";
import type { SlackAdapter } from "../integrations/slack/adapter";

interface AgentWithPersona {
  id: string;
  persona: {
    name: string;
    slackChannelId: string | null;
    slackBotToken: string | null;
  };
}

export class NotificationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly slack: SlackAdapter,
  ) {}

  private async resolveAgent(
    agentId: string,
  ): Promise<AgentWithPersona | null> {
    const agent = await this.prisma.agentInstance.findUnique({
      where: { id: agentId },
      include: { persona: true },
    });
    if (!agent) return null;
    return agent as unknown as AgentWithPersona;
  }

  private async initSlack(botToken: string): Promise<void> {
    await this.slack.healthCheck({ botToken });
  }

  async sendStageCompletion(
    agentId: string,
    stageName: string,
    summary: string,
  ): Promise<void> {
    try {
      const agent = await this.resolveAgent(agentId);
      if (!agent?.persona.slackChannelId) return;

      await this.initSlack(agent.persona.slackBotToken!);

      const blocks: Record<string, unknown>[] = [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Stage Completed: ${stageName}*`,
          },
        },
        { type: "divider" },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Agent:* ${agent.persona.name}\n*Summary:* ${summary}`,
          },
        },
      ];

      await this.slack.postMessage(
        agent.persona.slackChannelId,
        `Stage completed: ${stageName}`,
        blocks,
      );
    } catch (error) {
      console.error("Failed to send stage completion notification:", error);
    }
  }

  async sendDailyDigest(agentId: string): Promise<void> {
    try {
      const agent = await this.resolveAgent(agentId);
      if (!agent?.persona.slackChannelId) return;

      await this.initSlack(agent.persona.slackBotToken!);

      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const logs = await this.prisma.auditLog.findMany({
        where: {
          agentInstanceId: agentId,
          timestamp: { gte: since },
        },
        orderBy: { timestamp: "desc" },
      });

      const activitySummary =
        logs.length > 0
          ? logs.map((l) => `- *${l.action}*: ${l.outcome}`).join("\n")
          : "_No activity in the last 24 hours._";

      const blocks: Record<string, unknown>[] = [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Daily Digest: ${agent.persona.name}*`,
          },
        },
        { type: "divider" },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Activities (last 24h):* ${logs.length} events\n\n${activitySummary}`,
          },
        },
      ];

      await this.slack.postMessage(
        agent.persona.slackChannelId,
        `Daily Digest for ${agent.persona.name}`,
        blocks,
      );
    } catch (error) {
      console.error("Failed to send daily digest notification:", error);
    }
  }

  async sendMetricAlert(
    agentId: string,
    metric: string,
    threshold: number,
    actual: number,
  ): Promise<void> {
    try {
      const agent = await this.resolveAgent(agentId);
      if (!agent?.persona.slackChannelId) return;

      await this.initSlack(agent.persona.slackBotToken!);

      const blocks: Record<string, unknown>[] = [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*:warning: Metric Alert: ${metric}*`,
          },
        },
        { type: "divider" },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Agent:* ${agent.persona.name}\n*Metric:* ${metric}\n*Threshold:* ${threshold}\n*Actual:* ${actual}`,
          },
        },
      ];

      await this.slack.postMessage(
        agent.persona.slackChannelId,
        `Metric alert: ${metric} crossed threshold (${actual} > ${threshold})`,
        blocks,
      );
    } catch (error) {
      console.error("Failed to send metric alert notification:", error);
    }
  }

  async sendWorkflowCompletion(
    agentId: string,
    results: Record<string, unknown>,
  ): Promise<void> {
    try {
      const agent = await this.resolveAgent(agentId);
      if (!agent?.persona.slackChannelId) return;

      await this.initSlack(agent.persona.slackBotToken!);

      const resultEntries = Object.entries(results)
        .map(([key, value]) => `*${key}:* ${value}`)
        .join("\n");

      const blocks: Record<string, unknown>[] = [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Workflow Completed: ${agent.persona.name}*`,
          },
        },
        { type: "divider" },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: resultEntries,
          },
        },
      ];

      await this.slack.postMessage(
        agent.persona.slackChannelId,
        `Workflow completed for ${agent.persona.name}`,
        blocks,
      );
    } catch (error) {
      console.error("Failed to send workflow completion notification:", error);
    }
  }
}
