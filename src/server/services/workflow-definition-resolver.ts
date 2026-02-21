import type { PrismaClient } from "@prisma/client";
import type { StageDefinition } from "@/types/workflow";

export class WorkflowDefinitionResolver {
  constructor(private readonly prisma: PrismaClient) {}

  async resolve(workflowTemplateId: string): Promise<StageDefinition[]> {
    const workflowSkills = await this.prisma.workflowSkill.findMany({
      where: { workflowTemplateId },
      orderBy: { position: "asc" },
      include: {
        skill: true,
        rejectToSkill: true,
      },
    });

    return workflowSkills.map((ws, index) => {
      const nextWs = workflowSkills[index + 1];
      const approvalGate = ws.approvalOverride ?? ws.skill.approvalDefault;

      const stage: StageDefinition = {
        name: ws.skill.name,
        description: ws.skill.description,
        tools: ws.skill.tools as string[],
        promptTemplate: ws.skill.promptTemplate,
        transitions: {
          onComplete: nextWs?.skill.name ?? null,
          onReject: ws.rejectToSkill?.name ?? ws.skill.name,
        },
      };

      if (approvalGate) {
        stage.approvalGate = approvalGate as StageDefinition["approvalGate"];
      }

      if (ws.skill.monitoringConfig) {
        stage.monitoringHook = ws.skill.monitoringConfig as StageDefinition["monitoringHook"];
      }

      return stage;
    });
  }
}
