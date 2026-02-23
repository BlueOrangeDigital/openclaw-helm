import type { PrismaClient } from "@prisma/client";
import type { WorkflowEngine } from "./workflow-engine";
import type { CostTrackingService } from "./cost-tracking";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { ClaudeRuntime } from "@/server/agents/claude-runtime";
import type { NotificationService } from "./notification-service";
import type { PollingEngine } from "./polling-engine";
import type { ApprovalService } from "./approval";
import { buildStageSystemPrompt } from "@/server/agents/stage-prompt-builder";

// Approximate cost per token for claude-opus-4 (input: $15/MTok, output: $75/MTok)
const INPUT_COST_PER_TOKEN = 15 / 1_000_000;
const OUTPUT_COST_PER_TOKEN = 75 / 1_000_000;

const ESCALATION_DELAY_MS = 15 * 60 * 1000;

export class AgentExecutor {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly workflowEngine: WorkflowEngine,
    private readonly costTracking: CostTrackingService,
    private readonly lifecycle: AgentLifecycleService,
    private readonly runtime: ClaudeRuntime,
    private readonly notificationService?: NotificationService,
    private readonly pollingEngine?: PollingEngine,
    private readonly approvalService?: ApprovalService,
  ) {}

  async execute(agentId: string): Promise<{ output: string; toolCalls: { name: string; input: Record<string, unknown> }[] }> {
    // 1. Load agent with persona and workflow
    const agent = await this.prisma.agentInstance.findUniqueOrThrow({
      where: { id: agentId },
      include: {
        workflowTemplate: true,
        persona: { include: { owner: { select: { name: true, email: true } } } },
      },
    });

    // 1b. Fetch user profile for personalization
    const userProfile = await this.prisma.userProfile.findUnique({
      where: { userId: agent.persona.ownerUserId },
    });

    // 2. Skip if not RUNNING
    if (agent.state !== "RUNNING") {
      throw new Error("Agent is not in RUNNING state");
    }

    // 3. Evaluate stage
    const evaluation = await this.workflowEngine.evaluateStage(agentId);

    // 4. Handle approval gate
    if (evaluation.action === "NEEDS_APPROVAL") {
      if (this.approvalService && this.notificationService && this.pollingEngine) {
        // Check if a pending approval already exists for this stage
        const existingApprovals = await this.approvalService.findByAgent(agentId);
        const hasPending = existingApprovals.some(
          (a) =>
            a.stageName === evaluation.stage.name &&
            a.status === ("PENDING" as never),
        );

        if (!hasPending) {
          const approval = await this.approvalService.create({
            agentInstanceId: agentId,
            stageName: evaluation.stage.name,
            approvalType: "BINARY",
            payload: { description: evaluation.stage.description },
            approverUserId: agent.persona.ownerUserId,
          });

          await this.notificationService.sendApprovalRequest(
            agentId,
            approval.id,
            evaluation.stage.name,
            evaluation.stage.description,
          );

          await this.pollingEngine.scheduleEscalationCheck(
            approval.id,
            ESCALATION_DELAY_MS,
          );
        }
      }

      throw new Error("Stage requires approval before execution");
    }

    const stage = evaluation.stage;

    try {
      // 5. Knowledge doc content retrieval is deferred — KnowledgeDocument has no
      // content column yet (only contentHash and embeddingS3Key). Pass empty array
      // until S3 content retrieval is implemented.
      const knowledgeDocs: { title: string; content: string }[] = [];

      // 6. Extract prior stage outputs from stageContext
      const stageContext = (agent.stageContext ?? {}) as Record<
        string,
        { output?: string; completedAt?: string }
      >;
      const priorStageOutputs: Record<string, string> = {};
      for (const [stageName, ctx] of Object.entries(stageContext)) {
        if (ctx.output) {
          priorStageOutputs[stageName] = ctx.output;
        }
      }

      // 7. Build system prompt
      const systemPrompt = buildStageSystemPrompt({
        personaName: agent.persona.name,
        personalityConfig:
          agent.persona.personalityConfig as Record<string, unknown>,
        workflowName: agent.workflowTemplate.name,
        workflowDescription: agent.workflowTemplate.description ?? undefined,
        stageName: stage.name,
        stageDescription: stage.description,
        promptTemplate: stage.promptTemplate,
        tools: stage.tools,
        successCriteria: stage.successCriteria,
        knowledgeDocs,
        priorStageOutputs,
        userProfile: userProfile ? {
          name: agent.persona.owner?.name ?? agent.persona.owner?.email ?? "User",
          title: userProfile.title ?? undefined,
          company: userProfile.company ?? undefined,
          tone: userProfile.tone ?? undefined,
          formalityLevel: userProfile.formalityLevel ?? undefined,
          preferredSignOff: userProfile.preferredSignOff ?? undefined,
        } : undefined,
      });

      // 8. Build user prompt
      const userPrompt = `Execute the "${stage.name}" stage now. Use the available tools to accomplish the objectives described in your instructions.`;

      // 9. Execute via ClaudeRuntime
      const result = await this.runtime.executeStage(
        systemPrompt,
        userPrompt,
        stage.tools,
        10,
        agent.persona.ownerUserId,
      );

      // 10. Record cost
      const cost =
        result.tokensUsed.input * INPUT_COST_PER_TOKEN +
        result.tokensUsed.output * OUTPUT_COST_PER_TOKEN;

      await this.costTracking.recordUsage(agentId, cost, {
        userId: agent.persona.ownerUserId,
        workflowTemplateId: agent.workflowTemplate.id,
        stageName: stage.name,
        inputTokens: result.tokensUsed.input,
        outputTokens: result.tokensUsed.output,
      });

      // 11. Store output in stageContext
      const updatedContext = {
        ...stageContext,
        [stage.name]: {
          output: result.output,
          toolCalls: result.toolCalls,
          tokensUsed: result.tokensUsed,
          completedAt: new Date().toISOString(),
        },
      };

      await this.prisma.agentInstance.update({
        where: { id: agentId },
        data: {
          stageContext: JSON.parse(JSON.stringify(updatedContext)),
          lastActivityAt: new Date(),
        },
      });

      // 12. Audit log
      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "STAGE_EXECUTED",
          resourceType: "AgentInstance",
          resourceId: agentId,
          details: {
            stage: stage.name,
            tokensUsed: result.tokensUsed,
            toolCallCount: result.toolCalls.length,
            outputLength: result.output.length,
          },
          outcome: "SUCCESS",
          agentInstanceId: agentId,
        },
      });

      // 13. Advance to next stage
      await this.workflowEngine.advanceStage(agentId, "complete");

      return { output: result.output, toolCalls: result.toolCalls };
    } catch (error) {
      // Transition to FAILED — crash-recovery handles retries
      await this.lifecycle.transition(agentId, "FAILED" as never, "system");

      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "STAGE_EXECUTION_FAILED",
          resourceType: "AgentInstance",
          resourceId: agentId,
          details: {
            stage: stage.name,
            error: error instanceof Error ? error.message : String(error),
          },
          outcome: "FAILURE",
          agentInstanceId: agentId,
        },
      });

      throw error;
    }
  }
}
