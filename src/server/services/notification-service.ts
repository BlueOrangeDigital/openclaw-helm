import type { PrismaClient } from "@prisma/client";
import type { SlackAdapter } from "../integrations/slack/adapter";
import type { CredentialStore } from "../integrations/credential-store";

interface AgentWithPersona {
  id: string;
  personaId: string;
  slackThreadTs: string | null;
  persona: {
    name: string;
    ownerUserId: string;
    slackChannelId: string | null;
    slackBotToken: string | null;
  };
}

export class NotificationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly slack: SlackAdapter,
    private readonly credentialStore?: CredentialStore,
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

  private async initSlack(agent: AgentWithPersona): Promise<void> {
    // Priority 1: SlackApp bot token (per-persona dedicated app)
    if (this.credentialStore) {
      const slackApp = await this.prisma.slackApp.findUnique({
        where: { personaId: agent.personaId },
      });
      if (slackApp && slackApp.status === "ACTIVE" && slackApp.botToken) {
        const decrypted = this.credentialStore.decrypt(slackApp.botToken);
        await this.slack.healthCheck({ botToken: decrypted });
        return;
      }
    }

    // Priority 2: CredentialStore (shared workspace credentials)
    if (this.credentialStore) {
      try {
        const creds = await this.credentialStore.retrieve(
          agent.persona.ownerUserId,
          "slack",
        );
        await this.slack.healthCheck(creds);
        return;
      } catch {
        // Fall through to legacy bot token
      }
    }

    // Priority 3: Legacy bot token on persona
    if (agent.persona.slackBotToken) {
      await this.slack.healthCheck({ botToken: agent.persona.slackBotToken });
      return;
    }

    throw new Error("No Slack credentials available");
  }

  private async postToAgentChannel(
    agent: AgentWithPersona,
    text: string,
    blocks?: Record<string, unknown>[],
  ): Promise<void> {
    if (!agent.persona.slackChannelId) return;

    if (agent.slackThreadTs) {
      await this.slack.postThread(
        agent.persona.slackChannelId,
        agent.slackThreadTs,
        text,
        blocks,
      );
    } else {
      await this.slack.postMessage(
        agent.persona.slackChannelId,
        text,
        blocks,
      );
    }
  }

  async initializeThread(agentId: string): Promise<void> {
    const agent = await this.resolveAgent(agentId);
    if (!agent?.persona.slackChannelId) return;
    if (agent.slackThreadTs) return; // Already has a thread

    await this.initSlack(agent);

    const result = await this.slack.postMessage(
      agent.persona.slackChannelId,
      `Campaign Started: ${agent.persona.name}`,
      [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Campaign Started: ${agent.persona.name}*\n_All updates for this run will appear in this thread._`,
          },
        },
      ],
    );

    const ts = (result as { ts?: string })?.ts;
    if (ts) {
      await this.prisma.agentInstance.update({
        where: { id: agentId },
        data: { slackThreadTs: ts },
      });

      // Create SlackThreadMapping if a SlackApp exists for this persona
      const slackApp = await this.prisma.slackApp.findUnique({
        where: { personaId: agent.personaId },
      });
      if (slackApp && slackApp.channelId) {
        const conversation = await this.prisma.chatConversation.create({
          data: {
            personaId: agent.personaId,
            agentInstanceId: agent.id,
            userId: agent.persona.ownerUserId,
            title: `Campaign: ${agent.persona.name}`,
          },
        });
        await this.prisma.slackThreadMapping.create({
          data: {
            slackAppId: slackApp.id,
            threadTs: ts,
            channelId: slackApp.channelId,
            conversationId: conversation.id,
            agentInstanceId: agent.id,
          },
        });
      }
    }
  }

  async sendStageCompletion(
    agentId: string,
    stageName: string,
    summary: string,
  ): Promise<void> {
    try {
      const agent = await this.resolveAgent(agentId);
      if (!agent?.persona.slackChannelId) return;

      await this.initSlack(agent);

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

      await this.postToAgentChannel(
        agent,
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

      await this.initSlack(agent);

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

      await this.postToAgentChannel(
        agent,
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

      await this.initSlack(agent);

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

      await this.postToAgentChannel(
        agent,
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

      await this.initSlack(agent);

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

      await this.postToAgentChannel(
        agent,
        `Workflow completed for ${agent.persona.name}`,
        blocks,
      );
    } catch (error) {
      console.error("Failed to send workflow completion notification:", error);
    }
  }
}
