import type { PrismaClient, AgentState } from "@prisma/client";

const ACTIVE_STATES: AgentState[] = ["RUNNING", "BLOCKED", "PAUSED"];

export interface CampaignSummary {
  agentId: string;
  agentName: string;
  workflowName: string;
  currentStage: string | null;
  stageNumber: number;
  totalStages: number;
  state: AgentState;
  pendingApprovals: number;
  lastActivityAt: Date | null;
}

export class CampaignSummaryService {
  constructor(private readonly prisma: PrismaClient) {}

  async getActiveCampaigns(
    userId: string,
    excludeAgentId?: string,
  ): Promise<CampaignSummary[]> {
    const where: Record<string, unknown> = {
      persona: { ownerUserId: userId },
      state: { in: ACTIVE_STATES },
    };

    if (excludeAgentId) {
      where.id = { not: excludeAgentId };
    }

    const agents = await this.prisma.agentInstance.findMany({
      where,
      include: {
        persona: { select: { name: true } },
        workflowTemplate: { select: { name: true, stageDefinitions: true } },
        _count: {
          select: { approvalRequests: { where: { status: "PENDING" } } },
        },
      },
      orderBy: { lastActivityAt: "desc" },
      take: 5,
    });

    return agents.map((agent) => {
      const stages = (agent.workflowTemplate.stageDefinitions as Array<{ name: string }>) ?? [];
      const stageIndex = agent.currentStage
        ? stages.findIndex((s) => s.name === agent.currentStage)
        : -1;

      return {
        agentId: agent.id,
        agentName: agent.persona.name,
        workflowName: agent.workflowTemplate.name,
        currentStage: agent.currentStage,
        stageNumber: stageIndex >= 0 ? stageIndex + 1 : 0,
        totalStages: stages.length,
        state: agent.state,
        pendingApprovals: agent._count.approvalRequests,
        lastActivityAt: agent.lastActivityAt,
      };
    });
  }
}
