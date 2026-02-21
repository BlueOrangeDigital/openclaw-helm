import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { SendChatMessageSchema } from "@/lib/validation";
import { buildChatSystemPrompt } from "@/server/agents/chat-prompt-builder";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";
import { CredentialStore } from "@/server/integrations/credential-store";
import { ToolProvider } from "@/server/agents/tool-provider";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const agent = await prisma.agentInstance.findUnique({
      where: { id },
      include: { persona: true },
    });

    if (!agent) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }

    if (
      session.user.role !== "ADMIN" &&
      agent.persona.ownerUserId !== session.user.id
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const conversations = await prisma.chatConversation.findMany({
      where: { agentInstanceId: id, userId: session.user.id },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, createdAt: true, updatedAt: true },
    });

    return NextResponse.json(conversations);
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const body = await request.json();
    const parsed = SendChatMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const agent = await prisma.agentInstance.findUnique({
      where: { id },
      include: {
        persona: true,
        workflowTemplate: true,
      },
    });

    if (!agent) {
      return NextResponse.json({ error: "Agent not found" }, { status: 404 });
    }

    if (
      session.user.role !== "ADMIN" &&
      agent.persona.ownerUserId !== session.user.id
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Get or create conversation
    let conversationId = parsed.data.conversationId;
    if (conversationId) {
      // Validate ownership of existing conversation
      const existing = await prisma.chatConversation.findUnique({
        where: { id: conversationId },
      });
      if (
        !existing ||
        existing.agentInstanceId !== id ||
        existing.userId !== session.user.id
      ) {
        return NextResponse.json(
          { error: "Conversation not found" },
          { status: 404 },
        );
      }
    } else {
      const conversation = await prisma.chatConversation.create({
        data: {
          agentInstanceId: id,
          userId: session.user.id,
          title: parsed.data.message.slice(0, 100),
        },
      });
      conversationId = conversation.id;
    }

    // Save user message
    await prisma.chatMessage.create({
      data: {
        conversationId,
        role: "user",
        content: parsed.data.message,
      },
    });

    // Load conversation history
    const history = await prisma.chatMessage.findMany({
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
    const credentials = await prisma.integrationCredential.findMany({
      where: { userId: session.user.id, status: "CONNECTED" },
      select: { integration: true },
    });
    const connectedNames = credentials.map((c) => c.integration);

    // Build tools from connected integrations
    const registry = createDefaultRegistry();
    const credentialStore = new CredentialStore(prisma);
    const toolProvider = new ToolProvider(registry, credentialStore);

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

    const toolDefs = toolProvider.getToolsForStage(allToolNames);
    const systemPrompt = buildChatSystemPrompt({
      personaName: agent.persona.name,
      personalityConfig: agent.persona.personalityConfig as Record<string, unknown>,
      workflowName: agent.workflowTemplate.name,
      currentStage: agent.currentStage,
      connectedIntegrations: connectedNames,
    });

    // Create streaming response
    const anthropic = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          let totalInput = 0;
          let totalOutput = 0;
          const toolCalls: { name: string; input: Record<string, unknown>; result: unknown }[] = [];
          let fullText = "";
          let currentMessages = [...messages];
          const MAX_ITERATIONS = 10;

          for (let iteration = 0; iteration < MAX_ITERATIONS; iteration++) {
            const response = await anthropic.messages.create({
              model: "claude-sonnet-4-20250514",
              max_tokens: 16384,
              system: systemPrompt,
              messages: currentMessages,
              tools: toolDefs as Anthropic.Tool[],
            });

            totalInput += response.usage.input_tokens;
            totalOutput += response.usage.output_tokens;

            const toolUseBlocks = response.content.filter(
              (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
            );

            // Stream text blocks
            for (const block of response.content) {
              if (block.type === "text") {
                fullText += block.text;
                controller.enqueue(
                  encoder.encode(JSON.stringify({ type: "text", content: block.text }) + "\n"),
                );
              }
            }

            if (response.stop_reason !== "tool_use") {
              break;
            }

            // Handle tool calls
            currentMessages.push({ role: "assistant", content: response.content });
            const toolResults: Anthropic.ToolResultBlockParam[] = [];

            for (const toolUse of toolUseBlocks) {
              const displayName = toolUse.name.replace("__", ".");
              controller.enqueue(
                encoder.encode(
                  JSON.stringify({
                    type: "tool_call",
                    name: displayName,
                    input: toolUse.input,
                  }) + "\n",
                ),
              );

              try {
                const result = await toolProvider.handleToolCall(
                  toolUse.name,
                  toolUse.input as Record<string, unknown>,
                  session.user.id,
                );

                toolCalls.push({
                  name: displayName,
                  input: toolUse.input as Record<string, unknown>,
                  result,
                });

                controller.enqueue(
                  encoder.encode(
                    JSON.stringify({ type: "tool_result", name: displayName, result }) + "\n",
                  ),
                );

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

                controller.enqueue(
                  encoder.encode(
                    JSON.stringify({ type: "tool_result", name: displayName, result: { error: errMsg } }) + "\n",
                  ),
                );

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

          // Persist assistant message
          await prisma.chatMessage.create({
            data: {
              conversationId: conversationId!,
              role: "assistant",
              content: fullText,
              toolCalls: toolCalls.length > 0 ? JSON.parse(JSON.stringify(toolCalls)) : [],
              tokensUsed: { input: totalInput, output: totalOutput },
            },
          });

          // Send done event
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                type: "done",
                conversationId,
                tokensUsed: { input: totalInput, output: totalOutput },
              }) + "\n",
            ),
          );

          controller.close();
        } catch (error) {
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                type: "error",
                message: error instanceof Error ? error.message : "Unknown error",
              }) + "\n",
            ),
          );
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
