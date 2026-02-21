import type { PrismaClient } from "@prisma/client";
import type { WorkflowEngine } from "./workflow-engine";
import type { CostTrackingService } from "./cost-tracking";
import type { AgentLifecycleService } from "./agent-lifecycle";

export class AgentExecutor {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly workflowEngine: WorkflowEngine,
    private readonly costTracking: CostTrackingService,
    private readonly lifecycle: AgentLifecycleService,
  ) {}

  async execute(agentId: string): Promise<void> {
    // 1. Load agent
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
      include: { workflowTemplate: true },
    });

    // 2. Skip if not RUNNING
    if (agent.state !== "RUNNING") return;

    // 3. Evaluate stage
    const evaluation = await this.workflowEngine.evaluateStage(agentId);

    // 4. Skip if needs approval
    if (evaluation.action === "NEEDS_APPROVAL") return;

    // 5. Execute stage (placeholder for Claude SDK - Task 19)
    // Future: const result = await claudeSDK.runStage(evaluation.stage, agent);

    // 6. Update activity timestamp
    await this.prisma.agentInstance.update({
      where: { id: agentId },
      data: { lastActivityAt: new Date() },
    });

    // 7. Audit log
    await this.prisma.auditLog.create({
      data: {
        actorType: "SYSTEM",
        actorId: "system",
        action: "STAGE_EXECUTED",
        resourceType: "AgentInstance",
        resourceId: agentId,
        details: { stage: evaluation.stage.name },
        outcome: "SUCCESS",
        agentInstanceId: agentId,
      },
    });
  }
}
