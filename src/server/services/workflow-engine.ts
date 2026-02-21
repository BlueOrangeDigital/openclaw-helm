import type { PrismaClient } from "@prisma/client";
import type { ApprovalService } from "./approval";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { StageDefinition } from "@/types/workflow";

export interface StageEvaluation {
  action: "EXECUTE" | "NEEDS_APPROVAL";
  stage: StageDefinition;
}

export class WorkflowEngine {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly approvalService: ApprovalService,
    private readonly lifecycle: AgentLifecycleService,
  ) {}

  async evaluateStage(agentId: string): Promise<StageEvaluation> {
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
      include: { workflowTemplate: true },
    });

    const stages = agent.workflowTemplate.stageDefinitions as unknown as StageDefinition[];

    let currentStageName = agent.currentStage;

    if (!currentStageName) {
      currentStageName = stages[0].name;
      await this.prisma.agentInstance.update({
        where: { id: agentId },
        data: { currentStage: currentStageName },
      });
    }

    const stage = stages.find((s) => s.name === currentStageName);
    if (!stage) {
      throw new Error(
        `Stage "${currentStageName}" not found in workflow template`,
      );
    }

    if (stage.approvalGate) {
      const approvals = await this.approvalService.findByAgent(agentId);
      const resolved = approvals.find(
        (a) =>
          a.stageName === currentStageName &&
          (a.status === "APPROVED" || a.status === "REJECTED"),
      );
      if (!resolved) {
        return { action: "NEEDS_APPROVAL", stage };
      }
    }

    return { action: "EXECUTE", stage };
  }

  async advanceStage(
    agentId: string,
    outcome: "complete" | "reject",
  ): Promise<void> {
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
      include: { workflowTemplate: true },
    });

    if (!agent.currentStage) {
      throw new Error("Agent has no current stage");
    }

    const stages = agent.workflowTemplate.stageDefinitions as unknown as StageDefinition[];
    const stage = stages.find((s) => s.name === agent.currentStage);
    if (!stage) {
      throw new Error(
        `Stage "${agent.currentStage}" not found in workflow template`,
      );
    }

    if (outcome === "complete") {
      const next = stage.transitions.onComplete;
      if (next === null) {
        await this.lifecycle.transition(agentId, "COMPLETED" as never, "system");
        return;
      }
      await this.prisma.agentInstance.update({
        where: { id: agentId },
        data: { currentStage: next },
      });
    } else {
      const next = stage.transitions.onReject;
      if (!next) {
        throw new Error(`No onReject transition defined for stage "${agent.currentStage}"`);
      }
      await this.prisma.agentInstance.update({
        where: { id: agentId },
        data: { currentStage: next },
      });
    }
  }

  async isComplete(agentId: string): Promise<boolean> {
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
    });
    return agent.state === "COMPLETED" || agent.state === "ARCHIVED";
  }
}
