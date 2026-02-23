import Anthropic from "@anthropic-ai/sdk";
import type { PrismaClient } from "@prisma/client";
import { buildChatSystemPrompt } from "@/server/agents/chat-prompt-builder";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";
import type { ToolProvider } from "@/server/agents/tool-provider";
import { WorkflowEngine } from "@/server/services/workflow-engine";
import type { CostTrackingService } from "@/server/services/cost-tracking";
import { AgentLifecycleService } from "@/server/services/agent-lifecycle";
import { ApprovalService } from "@/server/services/approval";
import type { AgentExecutor } from "@/server/services/agent-executor";
import { CampaignSummaryService } from "@/server/services/campaign-summary";
import type { StageDefinition } from "@/types/workflow";

// Approximate cost per token for claude-opus-4 (input: $15/MTok, output: $75/MTok)
const INPUT_COST_PER_TOKEN = 15 / 1_000_000;
const OUTPUT_COST_PER_TOKEN = 75 / 1_000_000;

const MAX_ITERATIONS = 10;

export interface ChatCallbacks {
  onTextChunk: (text: string) => void;
  onToolCall: (name: string, input: Record<string, unknown>) => void;
  onToolResult: (name: string, result: unknown) => void;
  onToolError: (name: string, error: string) => void;
  onDone: (result: {
    conversationId: string;
    tokensUsed: { input: number; output: number };
  }) => void;
}

export interface ProcessMessageInput {
  personaId: string;
  agentInstanceId: string | null;
  conversationId: string | null;
  userId: string;
  message: string;
}

export class ChatService {
  constructor(
    private prisma: PrismaClient,
    private toolProvider: ToolProvider,
    private costTrackingService: CostTrackingService,
    private agentExecutor: AgentExecutor,
  ) {}

  async processMessage(
    input: ProcessMessageInput,
    callbacks: ChatCallbacks,
  ): Promise<void> {
    const { personaId, agentInstanceId, userId, message } = input;

    // Resolve persona and agent context
    let personaName: string;
    let personalityConfig: Record<string, unknown>;
    let workflowName: string = "";
    let workflowTemplateId: string = "";
    let currentStage: string | null = null;
    let stageContext: Record<string, { output?: string }> = {};
    const agentId: string | null = agentInstanceId;

    if (agentInstanceId) {
      // Agent-based chat: load agent with persona and workflow
      const agent = await this.prisma.agentInstance.findUnique({
        where: { id: agentInstanceId },
        include: {
          persona: true,
          workflowTemplate: true,
        },
      });

      if (!agent) {
        throw new Error("Agent not found");
      }

      personaName = agent.persona.name;
      personalityConfig = agent.persona.personalityConfig as Record<string, unknown>;
      workflowName = agent.workflowTemplate.name;
      workflowTemplateId = agent.workflowTemplate.id;
      currentStage = agent.currentStage;
      stageContext = (agent.stageContext ?? {}) as Record<string, { output?: string }>;
    } else {
      // General persona chat: load persona directly
      const persona = await (this.prisma as unknown as { persona: { findUnique: (args: { where: { id: string } }) => Promise<{ id: string; name: string; ownerUserId: string; personalityConfig: Record<string, unknown> } | null> } }).persona.findUnique({
        where: { id: personaId },
      });

      if (!persona) {
        throw new Error("Persona not found");
      }

      personaName = persona.name;
      personalityConfig = persona.personalityConfig as Record<string, unknown>;
    }

    // Fetch user profile for identity injection
    const userProfile = await this.prisma.userProfile.findUnique({
      where: { userId },
    });

    // Fetch active campaigns for campaign awareness
    const campaignSummaryService = new CampaignSummaryService(this.prisma);
    const activeCampaigns = await campaignSummaryService.getActiveCampaigns(
      userId,
      agentInstanceId ?? undefined,
    );

    // Get or create conversation
    let conversationId = input.conversationId;
    if (conversationId) {
      const existing = await this.prisma.chatConversation.findUnique({
        where: { id: conversationId },
      });
      if (
        !existing ||
        (agentInstanceId && existing.agentInstanceId !== agentInstanceId) ||
        (!agentInstanceId && existing.personaId !== personaId) ||
        existing.userId !== userId
      ) {
        throw new Error("Conversation not found");
      }
    } else {
      const conversationData: Record<string, unknown> = {
        userId,
        personaId,
        title: message.slice(0, 100),
      };
      if (agentInstanceId) {
        conversationData.agentInstanceId = agentInstanceId;
      }
      const conversation = await this.prisma.chatConversation.create({
        data: conversationData as { userId: string; personaId: string; title: string; agentInstanceId?: string },
      });
      conversationId = conversation.id;
    }

    // Save user message
    await this.prisma.chatMessage.create({
      data: {
        conversationId,
        role: "user",
        content: message,
      },
    });

    // Load conversation history
    const history = await this.prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: "asc" },
    });

    // Build Anthropic messages from history
    const messages: Anthropic.MessageParam[] = [];
    for (const msg of history) {
      if (msg.role === "user") {
        messages.push({ role: "user", content: msg.content });
      } else if (msg.role === "assistant") {
        messages.push({ role: "assistant", content: msg.content });
      }
    }

    // Get connected integrations for tools
    const credentials = await this.prisma.integrationCredential.findMany({
      where: { userId, status: "CONNECTED" },
      select: { integration: true },
    });
    const connectedNames = credentials.map((c: { integration: string }) => c.integration);

    // Build tools from connected integrations
    const registry = createDefaultRegistry();

    const allToolNames: string[] = [];
    for (const integrationName of connectedNames) {
      try {
        const adapter = registry.getAdapter(integrationName);
        const tools = adapter.getAvailableTools();
        for (const tool of tools) {
          allToolNames.push(`${integrationName}.${tool.name}`);
        }
      } catch {
        // Skip adapters that fail to load
      }
    }

    const toolDefs = this.toolProvider.getToolsForStage(allToolNames);

    // Get stage info for prompt (only for agent-based chat)
    let stageDefinition: StageDefinition | undefined;
    const priorStageOutputs: Record<string, string> = {};

    if (agentInstanceId) {
      try {
        const lifecycle = new AgentLifecycleService(this.prisma);
        const approvalService = new ApprovalService(this.prisma, lifecycle);
        const workflowEngine = new WorkflowEngine(this.prisma, approvalService, lifecycle);
        const evaluation = await workflowEngine.evaluateStage(agentInstanceId);
        stageDefinition = evaluation.stage;

        for (const [stageName, ctx] of Object.entries(stageContext)) {
          if (ctx.output) priorStageOutputs[stageName] = ctx.output;
        }
      } catch {
        // Agent may not have a workflow
      }
    }

    // Inject start_workflow_stage tool when a stage is available
    const workflowTool: Anthropic.Tool = {
      name: "start_workflow_stage",
      description:
        "Execute the current workflow stage. Call this when the user confirms they want to proceed with the workflow. The stage will be executed autonomously with all available tools.",
      input_schema: {
        type: "object" as const,
        properties: {
          confirmation: {
            type: "string",
            description: "Brief note about what the user confirmed",
          },
        },
        required: ["confirmation"],
      },
    };

    const allTools = stageDefinition
      ? [...(toolDefs as Anthropic.Tool[]), workflowTool]
      : (toolDefs as Anthropic.Tool[]);

    const systemPrompt = buildChatSystemPrompt({
      personaName,
      personalityConfig,
      workflowName,
      currentStage,
      connectedIntegrations: connectedNames,
      stageDefinition: stageDefinition
        ? {
            name: stageDefinition.name,
            description: stageDefinition.description,
            tools: stageDefinition.tools,
            promptTemplate: stageDefinition.promptTemplate,
            successCriteria: stageDefinition.successCriteria,
          }
        : undefined,
      priorStageOutputs:
        Object.keys(priorStageOutputs).length > 0 ? priorStageOutputs : undefined,
      userProfile: userProfile
        ? {
            name: userId,
            title: userProfile.title ?? undefined,
            company: userProfile.company ?? undefined,
            companyDescription: userProfile.companyDescription ?? undefined,
            tone: userProfile.tone ?? undefined,
            formalityLevel: userProfile.formalityLevel ?? undefined,
            preferredSignOff: userProfile.preferredSignOff ?? undefined,
            writingStyleSummary: userProfile.writingStyleSummary ?? undefined,
          }
        : undefined,
      activeCampaigns,
      isFirstMessage: !input.conversationId,
    });

    // Create Anthropic client
    const anthropic = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
    });

    // Run the agentic loop
    let totalInput = 0;
    let totalOutput = 0;
    const toolCalls: { name: string; input: Record<string, unknown>; result: unknown }[] = [];
    let fullText = "";
    const currentMessages = [...messages];

    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
      const response = await anthropic.messages.create({
        model: "claude-opus-4-6",
        max_tokens: 16384,
        system: systemPrompt,
        messages: currentMessages,
        tools: allTools,
      });

      totalInput += response.usage.input_tokens;
      totalOutput += response.usage.output_tokens;

      const toolUseBlocks = response.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
      );

      // Handle text blocks
      for (const block of response.content) {
        if (block.type === "text") {
          fullText += block.text;
          callbacks.onTextChunk(block.text);
        }
      }

      if (response.stop_reason !== "tool_use") {
        break;
      }

      // Handle tool calls
      currentMessages.push({ role: "assistant", content: response.content });
      const toolResults: Anthropic.ToolResultBlockParam[] = [];

      for (const toolUse of toolUseBlocks) {
        // Handle start_workflow_stage tool
        if (toolUse.name === "start_workflow_stage") {
          callbacks.onToolCall("start_workflow_stage", toolUse.input as Record<string, unknown>);

          try {
            // Auto-approve if the stage has an approval gate — the user
            // triggering start_workflow_stage from chat is implicit approval.
            if (agentId && stageDefinition?.approvalGate) {
              const lifecycle = new AgentLifecycleService(this.prisma);
              const approvalService = new ApprovalService(this.prisma, lifecycle);
              const existingApprovals = await approvalService.findByAgent(agentId);
              const alreadyResolved = existingApprovals.find(
                (a) =>
                  a.stageName === stageDefinition!.name &&
                  (a.status === "APPROVED" || a.status === "REJECTED"),
              );

              if (!alreadyResolved) {
                const pending = existingApprovals.find(
                  (a) =>
                    a.stageName === stageDefinition!.name &&
                    a.status === "PENDING",
                );

                if (pending) {
                  // Resolve existing pending approval
                  await approvalService.resolve(pending.id, "APPROVED", userId, true);
                } else {
                  // Create and immediately resolve approval
                  const approval = await approvalService.create({
                    agentInstanceId: agentId,
                    stageName: stageDefinition!.name,
                    approvalType: "BINARY",
                    payload: { approvedViaChat: true },
                    approverUserId: userId,
                  });
                  await approvalService.resolve(approval.id, "APPROVED", userId, true);
                }
              }
            }

            const stageResult = await this.agentExecutor.execute(agentId!);

            // Reload agent to get updated stage info
            const updatedAgent = await this.prisma.agentInstance.findUniqueOrThrow({
              where: { id: agentId! },
              select: { currentStage: true, stageContext: true },
            });

            const result = {
              success: true,
              completedStage: stageDefinition?.name,
              nextStage: updatedAgent.currentStage,
              stageOutput: stageResult.output,
              toolCallResults: stageResult.toolCalls.map((tc: { name: string; input: Record<string, unknown> }) => ({
                tool: tc.name,
                input: tc.input,
              })),
            };

            callbacks.onToolResult("start_workflow_stage", result);

            toolCalls.push({
              name: "start_workflow_stage",
              input: toolUse.input as Record<string, unknown>,
              result,
            });

            toolResults.push({
              type: "tool_result",
              tool_use_id: toolUse.id,
              content: JSON.stringify(result),
            });
          } catch (error) {
            const errMsg = error instanceof Error ? error.message : String(error);

            callbacks.onToolError("start_workflow_stage", errMsg);

            toolCalls.push({
              name: "start_workflow_stage",
              input: toolUse.input as Record<string, unknown>,
              result: { error: errMsg },
            });

            toolResults.push({
              type: "tool_result",
              tool_use_id: toolUse.id,
              content: `Error: ${errMsg}`,
              is_error: true,
            });
          }
          continue;
        }

        // Handle regular tool calls
        const displayName = toolUse.name.replace("__", ".");
        callbacks.onToolCall(displayName, toolUse.input as Record<string, unknown>);

        try {
          const result = await this.toolProvider.handleToolCall(
            toolUse.name,
            toolUse.input as Record<string, unknown>,
            userId,
          );

          toolCalls.push({
            name: displayName,
            input: toolUse.input as Record<string, unknown>,
            result,
          });

          callbacks.onToolResult(displayName, result);

          toolResults.push({
            type: "tool_result",
            tool_use_id: toolUse.id,
            content: JSON.stringify(result),
          });
        } catch (error) {
          const errMsg = error instanceof Error ? error.message : String(error);

          toolCalls.push({
            name: displayName,
            input: toolUse.input as Record<string, unknown>,
            result: { error: errMsg },
          });

          callbacks.onToolError(displayName, errMsg);

          toolResults.push({
            type: "tool_result",
            tool_use_id: toolUse.id,
            content: `Error: ${errMsg}`,
            is_error: true,
          });
        }
      }

      currentMessages.push({ role: "user", content: toolResults });
    }

    // Record chat cost
    if (agentId) {
      const chatCost = totalInput * INPUT_COST_PER_TOKEN + totalOutput * OUTPUT_COST_PER_TOKEN;
      try {
        await this.costTrackingService.recordUsage(agentId, chatCost, {
          userId,
          workflowTemplateId,
          stageName: "chat",
          inputTokens: totalInput,
          outputTokens: totalOutput,
        });
      } catch {
        // Cost tracking failure should not break the chat response
      }
    }

    // Persist assistant message
    await this.prisma.chatMessage.create({
      data: {
        conversationId: conversationId!,
        role: "assistant",
        content: fullText,
        toolCalls: toolCalls.length > 0 ? JSON.parse(JSON.stringify(toolCalls)) : [],
        tokensUsed: { input: totalInput, output: totalOutput },
      },
    });

    // Fire done callback
    callbacks.onDone({
      conversationId: conversationId!,
      tokensUsed: { input: totalInput, output: totalOutput },
    });
  }
}
