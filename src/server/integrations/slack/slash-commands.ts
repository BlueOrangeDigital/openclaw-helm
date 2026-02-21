import type { PrismaClient, User } from "@prisma/client";
import { AgentState } from "@prisma/client";
import type { AgentLifecycleService } from "../../services/agent-lifecycle";

export interface SlackCommandResponse {
  response_type: "ephemeral";
  text: string;
}

const AUTHORIZED_ROLES = ["ADMIN", "OWNER"];

export class SlashCommandHandler {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly lifecycleService: AgentLifecycleService,
  ) {}

  async handleCommand(
    command: string,
    text: string,
    slackUserEmail: string,
  ): Promise<SlackCommandResponse> {
    const trimmed = text.trim();
    if (!trimmed) {
      return {
        response_type: "ephemeral",
        text: "Usage: /agent <pause|resume|status|list> [agent-id]",
      };
    }

    // Look up platform user by email
    const user = await this.lookupUser(slackUserEmail);
    if (!user) {
      return {
        response_type: "ephemeral",
        text: `User not found for email: ${slackUserEmail}`,
      };
    }

    // Authorization check
    if (!AUTHORIZED_ROLES.includes(user.role)) {
      return {
        response_type: "ephemeral",
        text: `You are not authorized to use agent commands. Required role: OWNER or ADMIN.`,
      };
    }

    const parts = trimmed.split(/\s+/);
    const action = parts[0];
    const agentId = parts[1];

    switch (action) {
      case "pause":
        if (!agentId) {
          return { response_type: "ephemeral", text: "Usage: /agent pause <agent-id>" };
        }
        return this.handlePause(agentId, user.id);

      case "resume":
        if (!agentId) {
          return { response_type: "ephemeral", text: "Usage: /agent resume <agent-id>" };
        }
        return this.handleResume(agentId, user.id);

      case "status":
        if (!agentId) {
          return { response_type: "ephemeral", text: "Usage: /agent status <agent-id>" };
        }
        return this.handleStatus(agentId, user.id);

      case "list":
        return this.handleList(user.id);

      default:
        return {
          response_type: "ephemeral",
          text: `Unknown command: ${action}. Available commands: pause, resume, status, list`,
        };
    }
  }

  async handlePause(agentId: string, userId: string): Promise<SlackCommandResponse> {
    const agent = await this.prisma.agentInstance.findUnique({
      where: { id: agentId },
    });

    if (!agent) {
      return { response_type: "ephemeral", text: `Agent not found: ${agentId}` };
    }

    try {
      await this.lifecycleService.transition(agentId, AgentState.PAUSED, userId);
      return {
        response_type: "ephemeral",
        text: `Agent ${agentId} has been paused.`,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { response_type: "ephemeral", text: `Failed to pause agent: ${message}` };
    }
  }

  async handleResume(agentId: string, userId: string): Promise<SlackCommandResponse> {
    const agent = await this.prisma.agentInstance.findUnique({
      where: { id: agentId },
    });

    if (!agent) {
      return { response_type: "ephemeral", text: `Agent not found: ${agentId}` };
    }

    try {
      await this.lifecycleService.transition(agentId, AgentState.RUNNING, userId);
      return {
        response_type: "ephemeral",
        text: `Agent ${agentId} has been resumed.`,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { response_type: "ephemeral", text: `Failed to resume agent: ${message}` };
    }
  }

  async handleStatus(agentId: string, userId: string): Promise<SlackCommandResponse> {
    const agent = await this.prisma.agentInstance.findUnique({
      where: { id: agentId },
    });

    if (!agent) {
      return { response_type: "ephemeral", text: `Agent not found: ${agentId}` };
    }

    const costSpent = Number(agent.costSpent);
    const costBudget = Number(agent.costBudget);
    const stage = agent.currentStage ?? "N/A";

    return {
      response_type: "ephemeral",
      text: [
        `*Agent ${agentId}*`,
        `State: ${agent.state}`,
        `Stage: ${stage}`,
        `Cost: $${costSpent.toFixed(2)} / $${costBudget.toFixed(2)}`,
        agent.lastActivityAt
          ? `Last activity: ${agent.lastActivityAt.toISOString()}`
          : "Last activity: N/A",
      ].join("\n"),
    };
  }

  async handleList(userId: string): Promise<SlackCommandResponse> {
    const agents = await this.prisma.agentInstance.findMany({
      where: {
        persona: { ownerUserId: userId },
        state: {
          in: [
            AgentState.RUNNING,
            AgentState.PAUSED,
            AgentState.BLOCKED,
            AgentState.CREATED,
          ],
        },
      },
      include: { persona: true },
    });

    if (agents.length === 0) {
      return {
        response_type: "ephemeral",
        text: "No active agents found.",
      };
    }

    const lines = agents.map(
      (a) => `- ${a.id} | ${a.state} | ${a.currentStage ?? "N/A"}`,
    );

    return {
      response_type: "ephemeral",
      text: `*Your agents:*\n${lines.join("\n")}`,
    };
  }

  async lookupUser(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }
}
