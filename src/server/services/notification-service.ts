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

  private async resolveSlackCredentials(agent: AgentWithPersona): Promise<Record<string, string>> {
    // Priority 1: SlackApp bot token (per-persona dedicated app)
    if (this.credentialStore) {
      const slackApp = await this.prisma.slackApp.findUnique({
        where: { personaId: agent.personaId },
      });
      if (slackApp && slackApp.status === "ACTIVE" && slackApp.botToken) {
        const decrypted = this.credentialStore.decrypt(slackApp.botToken);
        return { botToken: decrypted };
      }
    }

    // Priority 2: CredentialStore (shared workspace credentials)
    if (this.credentialStore) {
      try {
        return await this.credentialStore.retrieve(
          agent.persona.ownerUserId,
          "slack",
        );
      } catch {
        // Fall through to legacy bot token
      }
    }

    // Priority 3: Legacy bot token on persona
    if (agent.persona.slackBotToken) {
      return { botToken: agent.persona.slackBotToken };
    }

    throw new Error("No Slack credentials available");
  }

  private async postToAgentChannel(
    agent: AgentWithPersona,
    text: string,
    credentials: Record<string, string>,
    blocks?: Record<string, unknown>[],
  ): Promise<unknown> {
    if (!agent.persona.slackChannelId) return;

    if (agent.slackThreadTs) {
      return this.slack.callTool("postThread", {
        channel: agent.persona.slackChannelId,
        threadTs: agent.slackThreadTs,
        text,
        blocks,
      }, credentials);
    } else {
      return this.slack.callTool("postMessage", {
        channel: agent.persona.slackChannelId,
        text,
        blocks,
      }, credentials);
    }
  }

  async initializeThread(agentId: string): Promise<void> {
    const agent = await this.resolveAgent(agentId);
    if (!agent?.persona.slackChannelId) return;
    if (agent.slackThreadTs) return; // Already has a thread

    const credentials = await this.resolveSlackCredentials(agent);

    const result = await this.slack.callTool("postMessage", {
      channel: agent.persona.slackChannelId,
      text: `Campaign Started: ${agent.persona.name}`,
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Campaign Started: ${agent.persona.name}*\n_All updates for this run will appear in this thread._`,
          },
        },
      ],
    }, credentials);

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

      const credentials = await this.resolveSlackCredentials(agent);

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
        credentials,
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

      const credentials = await this.resolveSlackCredentials(agent);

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
        credentials,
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

      const credentials = await this.resolveSlackCredentials(agent);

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
        credentials,
        blocks,
      );
    } catch (error) {
      console.error("Failed to send metric alert notification:", error);
    }
  }

  async sendApprovalRequest(
    agentId: string,
    approvalId: string,
    stageName: string,
    description: string,
  ): Promise<void> {
    try {
      const agent = await this.resolveAgent(agentId);
      if (!agent?.persona.slackChannelId) return;

      const credentials = await this.resolveSlackCredentials(agent);

      const blocks: Record<string, unknown>[] = [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Approval Required: ${stageName}*`,
          },
        },
        { type: "divider" },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Agent:* ${agent.persona.name}\n*Stage:* ${stageName}\n*Details:* ${description}\n\n_Reply or visit the dashboard to approve/reject._`,
          },
        },
      ];

      const result = await this.postToAgentChannel(
        agent,
        `Stage "${stageName}" needs your approval: ${description}. Reply or visit the dashboard to approve/reject.`,
        credentials,
        blocks,
      );

      // Store Slack message metadata on the approval record
      const ts = (result as { ts?: string })?.ts;
      if (ts) {
        await this.prisma.approvalRequest.update({
          where: { id: approvalId },
          data: {
            slackMessageTs: ts,
            slackChannelId: agent.persona.slackChannelId,
          },
        });
      }
    } catch (error) {
      console.error("Failed to send approval request notification:", error);
    }
  }

  async sendApprovalReminder(
    agentId: string,
    approvalId: string,
    stageName: string,
    attemptNumber: number,
  ): Promise<void> {
    try {
      const agent = await this.resolveAgent(agentId);
      if (!agent?.persona.slackChannelId) return;

      const credentials = await this.resolveSlackCredentials(agent);

      const blocks: Record<string, unknown>[] = [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Reminder: ${stageName} is still waiting for your approval (reminder #${attemptNumber}).*`,
          },
        },
      ];

      await this.postToAgentChannel(
        agent,
        `Reminder: Stage "${stageName}" is still waiting for your approval (reminder #${attemptNumber}).`,
        credentials,
        blocks,
      );
    } catch (error) {
      console.error("Failed to send approval reminder notification:", error);
    }
  }

  async sendApprovalEscalated(
    agentId: string,
    approvalId: string,
    stageName: string,
  ): Promise<void> {
    try {
      const agent = await this.resolveAgent(agentId);
      if (!agent?.persona.slackChannelId) return;

      const credentials = await this.resolveSlackCredentials(agent);

      // Notify agent thread
      const blocks: Record<string, unknown>[] = [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Escalated: ${stageName}*\nThis approval has been escalated to an admin.`,
          },
        },
      ];

      await this.postToAgentChannel(
        agent,
        `Approval for stage "${stageName}" has been escalated to an admin.`,
        credentials,
        blocks,
      );

      // Notify admin users
      const admins = await this.prisma.user.findMany({
        where: { role: "ADMIN" as never },
      });

      for (const admin of admins) {
        try {
          await this.slack.callTool("postMessage", {
            channel: agent.persona.slackChannelId,
            text: `Admin attention needed: Approval for stage "${stageName}" (agent: ${agent.persona.name}) has been escalated after multiple unanswered requests.`,
            blocks: [
              {
                type: "section",
                text: {
                  type: "mrkdwn",
                  text: `*Admin Escalation: ${stageName}*\n*Agent:* ${agent.persona.name}\n*Admin:* ${admin.name ?? admin.email}\n\nThis approval was not addressed after multiple reminders.`,
                },
              },
            ],
          }, credentials);
        } catch {
          // Continue notifying other admins if one fails
        }
      }
    } catch (error) {
      console.error("Failed to send approval escalated notification:", error);
    }
  }

  async sendWorkflowCompletion(
    agentId: string,
    results: Record<string, unknown>,
  ): Promise<void> {
    try {
      const agent = await this.resolveAgent(agentId);
      if (!agent?.persona.slackChannelId) return;

      const credentials = await this.resolveSlackCredentials(agent);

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
        credentials,
        blocks,
      );
    } catch (error) {
      console.error("Failed to send workflow completion notification:", error);
    }
  }
}
