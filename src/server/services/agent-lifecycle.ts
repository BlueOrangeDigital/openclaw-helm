import type { PrismaClient, AgentInstance, AgentState } from "@prisma/client";

const VALID_TRANSITIONS: Record<string, string[]> = {
  CREATED: ["RUNNING", "ARCHIVED"],
  RUNNING: ["BLOCKED", "PAUSED", "COMPLETED", "FAILED"],
  BLOCKED: ["RUNNING", "FAILED"],
  PAUSED: ["RUNNING"],
  COMPLETED: ["ARCHIVED"],
  FAILED: ["RUNNING", "ARCHIVED"],
  ARCHIVED: [],
};

export class AgentLifecycleService {
  constructor(private readonly prisma: PrismaClient) {}

  async transition(
    agentId: string,
    targetState: AgentState,
    actorId: string,
  ): Promise<AgentInstance> {
    return this.prisma.$transaction(async (tx) => {
      const agent = await tx.agentInstance.findUniqueOrThrow({
        where: { id: agentId },
      });

      const allowed = VALID_TRANSITIONS[agent.state] ?? [];
      if (!allowed.includes(targetState)) {
        throw new Error(
          `Invalid state transition: ${agent.state} -> ${targetState}`,
        );
      }

      const updated = await tx.agentInstance.update({
        where: { id: agentId },
        data: {
          state: targetState,
          lastActivityAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorType: actorId.startsWith("agent_") ? "AGENT" : "USER",
          actorId,
          action: "STATE_TRANSITION",
          resourceType: "AgentInstance",
          resourceId: agentId,
          details: { from: agent.state, to: targetState },
          outcome: "SUCCESS",
          agentInstanceId: agentId,
        },
      });

      return updated;
    });
  }
}
