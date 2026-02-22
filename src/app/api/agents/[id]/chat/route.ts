import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { SendChatMessageSchema } from "@/lib/validation";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";
import { CredentialStore } from "@/server/integrations/credential-store";
import { ToolProvider } from "@/server/agents/tool-provider";
import { WorkflowEngine } from "@/server/services/workflow-engine";
import { CostTrackingService } from "@/server/services/cost-tracking";
import { AgentLifecycleService } from "@/server/services/agent-lifecycle";
import { ApprovalService } from "@/server/services/approval";
import { AgentExecutor } from "@/server/services/agent-executor";
import { ClaudeRuntime } from "@/server/agents/claude-runtime";
import { ChatService } from "@/server/services/chat-service";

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

    // Validate agent ownership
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

    // Build dependencies for ChatService
    const registry = createDefaultRegistry();
    const credentialStore = new CredentialStore(prisma);
    const toolProvider = new ToolProvider(registry, credentialStore);
    const lifecycle = new AgentLifecycleService(prisma);
    const approvalService = new ApprovalService(prisma, lifecycle);
    const workflowEngine = new WorkflowEngine(prisma, approvalService, lifecycle);
    const costTrackingService = new CostTrackingService(prisma, lifecycle);
    const runtime = new ClaudeRuntime(toolProvider);
    const agentExecutor = new AgentExecutor(
      prisma,
      workflowEngine,
      costTrackingService,
      lifecycle,
      runtime,
    );

    const chatService = new ChatService(
      prisma,
      toolProvider,
      costTrackingService,
      agentExecutor,
    );

    // Create NDJSON stream
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          await chatService.processMessage(
            {
              personaId: agent.persona.id,
              agentInstanceId: id,
              conversationId: parsed.data.conversationId ?? null,
              userId: session.user.id,
              message: parsed.data.message,
            },
            {
              onTextChunk: (text) => {
                controller.enqueue(
                  encoder.encode(JSON.stringify({ type: "text", content: text }) + "\n"),
                );
              },
              onToolCall: (name, input) => {
                controller.enqueue(
                  encoder.encode(JSON.stringify({ type: "tool_call", name, input }) + "\n"),
                );
              },
              onToolResult: (name, result) => {
                controller.enqueue(
                  encoder.encode(JSON.stringify({ type: "tool_result", name, result }) + "\n"),
                );
              },
              onToolError: (name, error) => {
                controller.enqueue(
                  encoder.encode(
                    JSON.stringify({ type: "tool_result", name, result: { error } }) + "\n",
                  ),
                );
              },
              onDone: (result) => {
                controller.enqueue(
                  encoder.encode(
                    JSON.stringify({
                      type: "done",
                      conversationId: result.conversationId,
                      tokensUsed: result.tokensUsed,
                    }) + "\n",
                  ),
                );
              },
            },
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
