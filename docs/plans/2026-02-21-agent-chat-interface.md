# Agent Chat Interface Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a streaming chat interface so users can converse with agent personas using all connected integration tools.

**Architecture:** New Prisma models (ChatConversation, ChatMessage), streaming API route using Anthropic SDK, React client with NDJSON stream parsing. Reuses existing ToolProvider and CredentialStore.

**Tech Stack:** Next.js 16, Anthropic SDK 0.78, Prisma 6, TailwindCSS, lucide-react

**Design doc:** `docs/plans/2026-02-21-agent-chat-interface-design.md`

---

### Task 1: Add Prisma models for chat

**Files:**
- Modify: `prisma/schema.prisma`

**Step 1: Add ChatConversation and ChatMessage models to schema**

Add after the `SharedState` model block in `prisma/schema.prisma`:

```prisma
model ChatConversation {
  id              String   @id @default(cuid())
  agentInstanceId String   @map("agent_instance_id")
  userId          String   @map("user_id")
  title           String
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  agentInstance AgentInstance @relation(fields: [agentInstanceId], references: [id], onDelete: Cascade)
  user          User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  messages      ChatMessage[]

  @@index([agentInstanceId])
  @@index([userId])
  @@map("chat_conversations")
}

model ChatMessage {
  id             String   @id @default(cuid())
  conversationId String   @map("conversation_id")
  role           String   // "user" | "assistant"
  content        String   @db.Text
  toolCalls      Json     @default("[]") @map("tool_calls")
  tokensUsed     Json?    @map("tokens_used")
  createdAt      DateTime @default(now()) @map("created_at")

  conversation ChatConversation @relation(fields: [conversationId], references: [id], onDelete: Cascade)

  @@index([conversationId])
  @@map("chat_messages")
}
```

Also add the reverse relations:

In `AgentInstance` model, add:
```prisma
  chatConversations ChatConversation[]
```

In `User` model, add:
```prisma
  chatConversations ChatConversation[]
```

**Step 2: Generate Prisma client and run migration**

Run: `pnpm prisma migrate dev --name add-chat-models`
Expected: Migration created and applied successfully.

Run: `pnpm prisma generate`
Expected: Prisma Client generated.

**Step 3: Commit**

```bash
git add prisma/
git commit -m "feat: add ChatConversation and ChatMessage models"
```

---

### Task 2: Add chat validation schemas

**Files:**
- Modify: `src/lib/validation.ts`
- Test: `src/lib/validation.test.ts`

**Step 1: Write failing test for SendChatMessageSchema**

Add to `src/lib/validation.test.ts` (create if needed):

```typescript
import { describe, it, expect } from "vitest";
import { SendChatMessageSchema } from "./validation";

describe("SendChatMessageSchema", () => {
  it("accepts valid message with conversationId", () => {
    const result = SendChatMessageSchema.safeParse({
      conversationId: "abc123",
      message: "Hello agent",
    });
    expect(result.success).toBe(true);
  });

  it("accepts valid message without conversationId", () => {
    const result = SendChatMessageSchema.safeParse({
      message: "Hello agent",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty message", () => {
    const result = SendChatMessageSchema.safeParse({
      message: "",
    });
    expect(result.success).toBe(false);
  });

  it("rejects message over 10000 chars", () => {
    const result = SendChatMessageSchema.safeParse({
      message: "a".repeat(10001),
    });
    expect(result.success).toBe(false);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/lib/validation.test.ts`
Expected: FAIL — `SendChatMessageSchema` not exported.

**Step 3: Add the schema to validation.ts**

Add to `src/lib/validation.ts`:

```typescript
export const SendChatMessageSchema = z.object({
  conversationId: z.string().optional(),
  message: z.string().min(1).max(10000),
});
```

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/lib/validation.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/lib/validation.ts src/lib/validation.test.ts
git commit -m "feat: add SendChatMessageSchema for chat API"
```

---

### Task 3: Build system prompt constructor

**Files:**
- Create: `src/server/agents/chat-prompt-builder.ts`
- Test: `src/server/agents/chat-prompt-builder.test.ts`

**Step 1: Write failing test**

Create `src/server/agents/chat-prompt-builder.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { buildChatSystemPrompt } from "./chat-prompt-builder";

describe("buildChatSystemPrompt", () => {
  it("includes persona name and description", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Sales Agent",
      personalityConfig: { description: "A friendly sales rep" },
      workflowName: "ABM Campaign",
      currentStage: "campaign_strategy",
      connectedIntegrations: ["slack", "asana"],
    });

    expect(prompt).toContain("Sales Agent");
    expect(prompt).toContain("A friendly sales rep");
  });

  it("includes workflow context", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "ABM Campaign",
      currentStage: "icp_research",
      connectedIntegrations: [],
    });

    expect(prompt).toContain("ABM Campaign");
    expect(prompt).toContain("icp_research");
  });

  it("lists connected integrations", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "Workflow",
      currentStage: null,
      connectedIntegrations: ["slack", "asana"],
    });

    expect(prompt).toContain("slack");
    expect(prompt).toContain("asana");
  });

  it("handles no connected integrations", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "Workflow",
      currentStage: null,
      connectedIntegrations: [],
    });

    expect(prompt).toContain("No integrations");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/server/agents/chat-prompt-builder.test.ts`
Expected: FAIL — module not found.

**Step 3: Implement chat-prompt-builder.ts**

Create `src/server/agents/chat-prompt-builder.ts`:

```typescript
interface ChatPromptConfig {
  personaName: string;
  personalityConfig: Record<string, unknown>;
  workflowName: string;
  currentStage: string | null;
  connectedIntegrations: string[];
}

export function buildChatSystemPrompt(config: ChatPromptConfig): string {
  const { personaName, personalityConfig, workflowName, currentStage, connectedIntegrations } = config;

  const description = (personalityConfig.description as string) ?? "";

  const stageInfo = currentStage
    ? `You are currently working on the "${workflowName}" workflow, at the "${currentStage}" stage.`
    : `You are currently assigned to the "${workflowName}" workflow.`;

  const integrationInfo =
    connectedIntegrations.length > 0
      ? `You have access to the following integrations and can use them when helpful:\n${connectedIntegrations.map((i) => `- ${i}`).join("\n")}\n\nWhen you use a tool, explain what you're doing and share the result with the user.`
      : "No integrations are currently connected.";

  return `You are ${personaName}.${description ? ` ${description}` : ""}

${stageInfo}

${integrationInfo}`;
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/server/agents/chat-prompt-builder.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/server/agents/chat-prompt-builder.ts src/server/agents/chat-prompt-builder.test.ts
git commit -m "feat: add system prompt builder for agent chat"
```

---

### Task 4: Build streaming chat API route (POST)

**Files:**
- Create: `src/app/api/agents/[id]/chat/route.ts`
- Test: `src/app/api/agents/[id]/chat/route.test.ts`

**Step 1: Write failing test**

Create `src/app/api/agents/[id]/chat/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock dependencies
vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    agentInstance: { findUnique: vi.fn() },
    chatConversation: { create: vi.fn(), findUnique: vi.fn() },
    chatMessage: { create: vi.fn(), findMany: vi.fn() },
    integrationCredential: { findMany: vi.fn() },
  },
}));

vi.mock("@anthropic-ai/sdk", () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      messages: {
        create: vi.fn().mockResolvedValue({
          content: [{ type: "text", text: "Hello from agent" }],
          stop_reason: "end_turn",
          usage: { input_tokens: 100, output_tokens: 50 },
        }),
      },
    })),
  };
});

vi.mock("@/server/integrations/registry-setup", () => ({
  createDefaultRegistry: vi.fn().mockReturnValue({
    getAdapter: vi.fn().mockReturnValue({
      getAvailableTools: vi.fn().mockReturnValue([]),
    }),
    getAllAdapters: vi.fn().mockReturnValue([]),
  }),
}));

import { POST } from "./route";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { NextRequest } from "next/server";

describe("POST /api/agents/[id]/chat", () => {
  const mockAgent = {
    id: "agent-1",
    persona: {
      name: "Sales Agent",
      ownerUserId: "user-1",
      personalityConfig: { description: "Friendly" },
    },
    workflowTemplate: { name: "ABM Campaign" },
    currentStage: "campaign_strategy",
    costSpent: 0,
    costBudget: 10,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "user-1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValue(mockAgent as never);
    vi.mocked(prisma.chatConversation.create).mockResolvedValue({
      id: "conv-1",
      title: "Hello",
      agentInstanceId: "agent-1",
      userId: "user-1",
      createdAt: new Date(),
      updatedAt: new Date(),
    } as never);
    vi.mocked(prisma.chatMessage.create).mockResolvedValue({} as never);
    vi.mocked(prisma.chatMessage.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.integrationCredential.findMany).mockResolvedValue([] as never);
  });

  it("returns 400 for empty message", async () => {
    const req = new NextRequest("http://localhost/api/agents/agent-1/chat", {
      method: "POST",
      body: JSON.stringify({ message: "" }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req, { params: Promise.resolve({ id: "agent-1" }) });
    expect(res.status).toBe(400);
  });

  it("returns 404 for non-existent agent", async () => {
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat", {
      method: "POST",
      body: JSON.stringify({ message: "Hello" }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req, { params: Promise.resolve({ id: "agent-1" }) });
    expect(res.status).toBe(404);
  });

  it("returns a streaming response for valid message", async () => {
    const req = new NextRequest("http://localhost/api/agents/agent-1/chat", {
      method: "POST",
      body: JSON.stringify({ message: "Hello" }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req, { params: Promise.resolve({ id: "agent-1" }) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-ndjson");
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/app/api/agents/\\[id\\]/chat/route.test.ts`
Expected: FAIL — module not found.

**Step 3: Implement the streaming POST route**

Create `src/app/api/agents/[id]/chat/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { SendChatMessageSchema } from "@/lib/validation";
import { buildChatSystemPrompt } from "@/server/agents/chat-prompt-builder";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";
import { CredentialStore } from "@/server/integrations/credential-store";
import { ToolProvider } from "@/server/agents/tool-provider";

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
    if (!conversationId) {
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
          let iterating = true;

          while (iterating) {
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

            if (toolUseBlocks.length === 0 || response.stop_reason === "end_turn") {
              iterating = false;
              break;
            }

            // Handle tool calls
            currentMessages.push({ role: "assistant", content: response.content });
            const toolResults: Anthropic.ToolResultBlockParam[] = [];

            for (const toolUse of toolUseBlocks) {
              controller.enqueue(
                encoder.encode(
                  JSON.stringify({
                    type: "tool_call",
                    name: toolUse.name,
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
                  name: toolUse.name,
                  input: toolUse.input as Record<string, unknown>,
                  result,
                });

                controller.enqueue(
                  encoder.encode(
                    JSON.stringify({ type: "tool_result", name: toolUse.name, result }) + "\n",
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
                  name: toolUse.name,
                  input: toolUse.input as Record<string, unknown>,
                  result: { error: errMsg },
                });

                controller.enqueue(
                  encoder.encode(
                    JSON.stringify({ type: "tool_result", name: toolUse.name, result: { error: errMsg } }) + "\n",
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
```

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/app/api/agents/\\[id\\]/chat/route.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/api/agents/\\[id\\]/chat/
git commit -m "feat: add streaming POST chat API route"
```

---

### Task 5: Add GET routes for conversations and messages

**Files:**
- Modify: `src/app/api/agents/[id]/chat/route.ts` (add GET)
- Create: `src/app/api/agents/[id]/chat/[conversationId]/route.ts`
- Test: `src/app/api/agents/[id]/chat/[conversationId]/route.test.ts`

**Step 1: Add GET handler to chat/route.ts for listing conversations**

Add to `src/app/api/agents/[id]/chat/route.ts`:

```typescript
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
```

**Step 2: Create the conversation messages route**

Create `src/app/api/agents/[id]/chat/[conversationId]/route.ts`:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string; conversationId: string }> },
) {
  try {
    const session = await requireAuth();
    const { id, conversationId } = await params;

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

    const conversation = await prisma.chatConversation.findUnique({
      where: { id: conversationId },
      include: {
        messages: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!conversation || conversation.agentInstanceId !== id) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    return NextResponse.json(conversation);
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
```

**Step 3: Write test for GET conversation messages**

Create `src/app/api/agents/[id]/chat/[conversationId]/route.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    agentInstance: { findUnique: vi.fn() },
    chatConversation: { findUnique: vi.fn() },
  },
}));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { NextRequest } from "next/server";

describe("GET /api/agents/[id]/chat/[conversationId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "user-1", role: "ADMIN" },
    } as never);
  });

  it("returns conversation with messages", async () => {
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValue({
      id: "agent-1",
      persona: { ownerUserId: "user-1" },
    } as never);

    vi.mocked(prisma.chatConversation.findUnique).mockResolvedValue({
      id: "conv-1",
      agentInstanceId: "agent-1",
      title: "Test",
      messages: [
        { id: "msg-1", role: "user", content: "Hello", toolCalls: [], tokensUsed: null },
        { id: "msg-2", role: "assistant", content: "Hi!", toolCalls: [], tokensUsed: { input: 10, output: 5 } },
      ],
    } as never);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat/conv-1");
    const res = await GET(req, {
      params: Promise.resolve({ id: "agent-1", conversationId: "conv-1" }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.messages).toHaveLength(2);
  });

  it("returns 404 for non-existent conversation", async () => {
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValue({
      id: "agent-1",
      persona: { ownerUserId: "user-1" },
    } as never);
    vi.mocked(prisma.chatConversation.findUnique).mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat/bad-id");
    const res = await GET(req, {
      params: Promise.resolve({ id: "agent-1", conversationId: "bad-id" }),
    });

    expect(res.status).toBe(404);
  });
});
```

**Step 4: Run tests**

Run: `pnpm vitest run src/app/api/agents/\\[id\\]/chat/`
Expected: PASS

**Step 5: Commit**

```bash
git add src/app/api/agents/\\[id\\]/chat/
git commit -m "feat: add GET routes for conversations and messages"
```

---

### Task 6: Build ToolCallCard component

**Files:**
- Create: `src/components/tool-call-card.tsx`
- Test: `src/components/tool-call-card.test.tsx`

**Step 1: Write failing test**

Create `src/components/tool-call-card.test.tsx`:

```typescript
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToolCallCard } from "./tool-call-card";

describe("ToolCallCard", () => {
  it("renders tool name", () => {
    render(
      <ToolCallCard
        name="asana.createTask"
        input={{ projectId: "123", data: { name: "Test task" } }}
        result={{ data: { gid: "456" } }}
      />,
    );
    expect(screen.getByText("asana.createTask")).toBeInTheDocument();
  });

  it("is collapsed by default", () => {
    render(
      <ToolCallCard
        name="slack.postMessage"
        input={{ channel: "C123", text: "Hello" }}
        result={{ ok: true }}
      />,
    );
    expect(screen.queryByText(/"channel"/)).not.toBeInTheDocument();
  });

  it("expands to show input and result on click", async () => {
    const user = userEvent.setup();
    render(
      <ToolCallCard
        name="slack.postMessage"
        input={{ channel: "C123", text: "Hello" }}
        result={{ ok: true }}
      />,
    );

    await user.click(screen.getByRole("button"));
    expect(screen.getByText(/C123/)).toBeInTheDocument();
  });

  it("shows error state for error results", () => {
    render(
      <ToolCallCard
        name="asana.createTask"
        input={{ projectId: "123" }}
        result={{ error: "Not found" }}
      />,
    );
    expect(screen.getByTestId("tool-call-error")).toBeInTheDocument();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/components/tool-call-card.test.tsx`
Expected: FAIL

**Step 3: Implement ToolCallCard**

Create `src/components/tool-call-card.tsx`:

```typescript
"use client";

import { useState } from "react";
import { ChevronRight, ChevronDown, CheckCircle, XCircle } from "lucide-react";

interface ToolCallCardProps {
  name: string;
  input: Record<string, unknown>;
  result?: unknown;
  loading?: boolean;
}

export function ToolCallCard({ name, input, result, loading }: ToolCallCardProps) {
  const [expanded, setExpanded] = useState(false);
  const isError = result && typeof result === "object" && "error" in (result as Record<string, unknown>);

  return (
    <div className="my-2 rounded-md border border-gray-200 bg-gray-50 text-sm">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-gray-400" />
        ) : (
          <ChevronRight className="h-4 w-4 text-gray-400" />
        )}
        <span className="font-mono text-xs font-medium text-gray-700">
          {name}
        </span>
        {loading ? (
          <span className="ml-auto text-xs text-gray-400">Running...</span>
        ) : isError ? (
          <XCircle className="ml-auto h-4 w-4 text-red-500" data-testid="tool-call-error" />
        ) : result !== undefined ? (
          <CheckCircle className="ml-auto h-4 w-4 text-green-500" />
        ) : null}
      </button>

      {expanded && (
        <div className="border-t border-gray-200 px-3 py-2 space-y-2">
          <div>
            <p className="text-xs font-medium text-gray-500">Input</p>
            <pre className="mt-1 overflow-x-auto rounded bg-white p-2 text-xs text-gray-700">
              {JSON.stringify(input, null, 2)}
            </pre>
          </div>
          {result !== undefined && (
            <div>
              <p className="text-xs font-medium text-gray-500">Result</p>
              <pre className="mt-1 overflow-x-auto rounded bg-white p-2 text-xs text-gray-700">
                {JSON.stringify(result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/components/tool-call-card.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add src/components/tool-call-card.tsx src/components/tool-call-card.test.tsx
git commit -m "feat: add ToolCallCard component"
```

---

### Task 7: Build ChatInterface client component

**Files:**
- Create: `src/components/chat-interface.tsx`
- Test: `src/components/chat-interface.test.tsx`

**Step 1: Write failing test**

Create `src/components/chat-interface.test.tsx`:

```typescript
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChatInterface } from "./chat-interface";

// Mock fetch
global.fetch = vi.fn();

describe("ChatInterface", () => {
  it("renders message input", () => {
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId={null}
        initialMessages={[]}
      />,
    );
    expect(screen.getByPlaceholderText(/message/i)).toBeInTheDocument();
  });

  it("renders initial messages", () => {
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId="conv-1"
        initialMessages={[
          { id: "1", role: "user", content: "Hello", toolCalls: [], tokensUsed: null, createdAt: new Date().toISOString() },
          { id: "2", role: "assistant", content: "Hi there!", toolCalls: [], tokensUsed: null, createdAt: new Date().toISOString() },
        ]}
      />,
    );
    expect(screen.getByText("Hello")).toBeInTheDocument();
    expect(screen.getByText("Hi there!")).toBeInTheDocument();
  });

  it("disables send button when input is empty", () => {
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId={null}
        initialMessages={[]}
      />,
    );
    expect(screen.getByRole("button", { name: /send/i })).toBeDisabled();
  });

  it("enables send button when input has text", async () => {
    const user = userEvent.setup();
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId={null}
        initialMessages={[]}
      />,
    );
    await user.type(screen.getByPlaceholderText(/message/i), "Hello");
    expect(screen.getByRole("button", { name: /send/i })).not.toBeDisabled();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/components/chat-interface.test.tsx`
Expected: FAIL

**Step 3: Implement ChatInterface**

Create `src/components/chat-interface.tsx`:

```typescript
"use client";

import { useState, useRef, useEffect } from "react";
import { Send } from "lucide-react";
import { ToolCallCard } from "./tool-call-card";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls: { name: string; input: Record<string, unknown>; result?: unknown }[];
  tokensUsed: { input: number; output: number } | null;
  createdAt: string;
}

interface StreamEvent {
  type: "text" | "tool_call" | "tool_result" | "done" | "error";
  content?: string;
  name?: string;
  input?: Record<string, unknown>;
  result?: unknown;
  conversationId?: string;
  tokensUsed?: { input: number; output: number };
  message?: string;
}

interface ChatInterfaceProps {
  agentId: string;
  conversationId: string | null;
  initialMessages: Message[];
  onConversationCreated?: (id: string) => void;
}

export function ChatInterface({
  agentId,
  conversationId: initialConversationId,
  initialMessages,
  onConversationCreated,
}: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [conversationId, setConversationId] = useState(initialConversationId);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  async function handleSend() {
    if (!input.trim() || streaming) return;

    const userMessage: Message = {
      id: `temp-${Date.now()}`,
      role: "user",
      content: input.trim(),
      toolCalls: [],
      tokensUsed: null,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setStreaming(true);

    // Create placeholder assistant message
    const assistantId = `temp-assistant-${Date.now()}`;
    const assistantMessage: Message = {
      id: assistantId,
      role: "assistant",
      content: "",
      toolCalls: [],
      tokensUsed: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, assistantMessage]);

    try {
      const res = await fetch(`/api/agents/${agentId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId,
          message: userMessage.content,
        }),
      });

      if (!res.ok || !res.body) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: "Failed to get response." }
              : m,
          ),
        );
        setStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const event: StreamEvent = JSON.parse(line);

          if (event.type === "text") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + (event.content ?? "") }
                  : m,
              ),
            );
          } else if (event.type === "tool_call") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      toolCalls: [
                        ...m.toolCalls,
                        {
                          name: event.name!,
                          input: event.input ?? {},
                        },
                      ],
                    }
                  : m,
              ),
            );
          } else if (event.type === "tool_result") {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const updatedCalls = [...m.toolCalls];
                const lastCall = updatedCalls.findLast(
                  (tc) => tc.name === event.name && !tc.result,
                );
                if (lastCall) lastCall.result = event.result;
                return { ...m, toolCalls: updatedCalls };
              }),
            );
          } else if (event.type === "done") {
            if (event.conversationId && !conversationId) {
              setConversationId(event.conversationId);
              onConversationCreated?.(event.conversationId);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, tokensUsed: event.tokensUsed ?? null }
                  : m,
              ),
            );
          } else if (event.type === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + `\n\nError: ${event.message}` }
                  : m,
              ),
            );
          }
        }
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: m.content || "Connection error." }
            : m,
        ),
      );
    } finally {
      setStreaming(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <p className="text-center text-sm text-gray-400 pt-8">
            Start a conversation with your agent.
          </p>
        )}
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[75%] rounded-lg px-4 py-2 ${
                msg.role === "user"
                  ? "bg-blue-600 text-white"
                  : "border border-gray-200 bg-white text-gray-900"
              }`}
            >
              <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
              {msg.toolCalls.map((tc, i) => (
                <ToolCallCard
                  key={`${msg.id}-tool-${i}`}
                  name={tc.name}
                  input={tc.input}
                  result={tc.result}
                  loading={!tc.result}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-gray-200 bg-white p-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message..."
            disabled={streaming}
            className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!input.trim() || streaming}
            aria-label="Send"
            className="inline-flex items-center rounded-md bg-blue-600 px-3 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/components/chat-interface.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add src/components/chat-interface.tsx src/components/chat-interface.test.tsx
git commit -m "feat: add ChatInterface client component with streaming"
```

---

### Task 8: Build ConversationSidebar component

**Files:**
- Create: `src/components/conversation-sidebar.tsx`
- Test: `src/components/conversation-sidebar.test.tsx`

**Step 1: Write failing test**

Create `src/components/conversation-sidebar.test.tsx`:

```typescript
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConversationSidebar } from "./conversation-sidebar";

describe("ConversationSidebar", () => {
  const conversations = [
    { id: "c1", title: "First chat", createdAt: "2026-02-21T00:00:00Z", updatedAt: "2026-02-21T00:00:00Z" },
    { id: "c2", title: "Second chat", createdAt: "2026-02-20T00:00:00Z", updatedAt: "2026-02-20T00:00:00Z" },
  ];

  it("renders conversation list", () => {
    render(
      <ConversationSidebar
        conversations={conversations}
        activeId={null}
        onSelect={vi.fn()}
        onNew={vi.fn()}
      />,
    );
    expect(screen.getByText("First chat")).toBeInTheDocument();
    expect(screen.getByText("Second chat")).toBeInTheDocument();
  });

  it("highlights active conversation", () => {
    render(
      <ConversationSidebar
        conversations={conversations}
        activeId="c1"
        onSelect={vi.fn()}
        onNew={vi.fn()}
      />,
    );
    const active = screen.getByText("First chat").closest("button");
    expect(active?.className).toContain("bg-blue-50");
  });

  it("calls onSelect when conversation clicked", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationSidebar
        conversations={conversations}
        activeId={null}
        onSelect={onSelect}
        onNew={vi.fn()}
      />,
    );
    await user.click(screen.getByText("Second chat"));
    expect(onSelect).toHaveBeenCalledWith("c2");
  });

  it("calls onNew when new conversation button clicked", async () => {
    const onNew = vi.fn();
    const user = userEvent.setup();
    render(
      <ConversationSidebar
        conversations={conversations}
        activeId={null}
        onSelect={vi.fn()}
        onNew={onNew}
      />,
    );
    await user.click(screen.getByText(/new/i));
    expect(onNew).toHaveBeenCalled();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/components/conversation-sidebar.test.tsx`
Expected: FAIL

**Step 3: Implement ConversationSidebar**

Create `src/components/conversation-sidebar.tsx`:

```typescript
"use client";

import { Plus, MessageSquare } from "lucide-react";

interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

interface ConversationSidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}

export function ConversationSidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
}: ConversationSidebarProps) {
  return (
    <div className="flex h-full w-64 flex-col border-r border-gray-200 bg-white">
      <div className="border-b border-gray-200 p-3">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <Plus className="h-4 w-4" />
          New conversation
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {conversations.length === 0 ? (
          <p className="p-4 text-center text-xs text-gray-400">
            No conversations yet
          </p>
        ) : (
          <ul className="space-y-1 p-2">
            {conversations.map((conv) => (
              <li key={conv.id}>
                <button
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${
                    activeId === conv.id
                      ? "bg-blue-50 text-blue-700"
                      : "text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  <MessageSquare className="h-4 w-4 shrink-0" />
                  <span className="truncate">{conv.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/components/conversation-sidebar.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add src/components/conversation-sidebar.tsx src/components/conversation-sidebar.test.tsx
git commit -m "feat: add ConversationSidebar component"
```

---

### Task 9: Build ChatPage and wire everything together

**Files:**
- Create: `src/app/dashboard/agents/[id]/chat/page.tsx`
- Modify: `src/app/dashboard/agents/[id]/page.tsx` (add Chat button)

**Step 1: Create the chat page (server component)**

Create `src/app/dashboard/agents/[id]/chat/page.tsx`:

```typescript
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { ChatPageClient } from "@/components/chat-page-client";

export default async function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAuth();
  const { id } = await params;

  const agent = await prisma.agentInstance.findUnique({
    where: { id },
    include: {
      persona: true,
      workflowTemplate: true,
    },
  });

  if (!agent) notFound();

  if (
    session.user.role !== "ADMIN" &&
    agent.persona.ownerUserId !== session.user.id
  ) {
    notFound();
  }

  const conversations = await prisma.chatConversation.findMany({
    where: { agentInstanceId: id, userId: session.user.id },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, createdAt: true, updatedAt: true },
  });

  return (
    <div className="flex h-[calc(100vh-4rem)] -m-6">
      <ChatPageClient
        agentId={id}
        personaName={agent.persona.name}
        conversations={conversations.map((c) => ({
          ...c,
          createdAt: c.createdAt.toISOString(),
          updatedAt: c.updatedAt.toISOString(),
        }))}
      />
    </div>
  );
}
```

**Step 2: Create ChatPageClient component**

Create `src/components/chat-page-client.tsx`:

```typescript
"use client";

import { useState, useCallback } from "react";
import { ConversationSidebar } from "./conversation-sidebar";
import { ChatInterface } from "./chat-interface";

interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

interface ChatPageClientProps {
  agentId: string;
  personaName: string;
  conversations: Conversation[];
}

export function ChatPageClient({
  agentId,
  personaName,
  conversations: initialConversations,
}: ChatPageClientProps) {
  const [conversations, setConversations] = useState(initialConversations);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<never[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const handleSelectConversation = useCallback(
    async (id: string) => {
      setActiveConversationId(id);
      setLoadingMessages(true);
      try {
        const res = await fetch(`/api/agents/${agentId}/chat/${id}`);
        if (res.ok) {
          const data = await res.json();
          setMessages(data.messages);
        }
      } finally {
        setLoadingMessages(false);
      }
    },
    [agentId],
  );

  const handleNewConversation = useCallback(() => {
    setActiveConversationId(null);
    setMessages([]);
  }, []);

  const handleConversationCreated = useCallback(
    (id: string) => {
      setActiveConversationId(id);
      // Add to sidebar
      setConversations((prev) => [
        { id, title: "New conversation", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
        ...prev,
      ]);
    },
    [],
  );

  return (
    <div className="flex h-full w-full">
      <ConversationSidebar
        conversations={conversations}
        activeId={activeConversationId}
        onSelect={handleSelectConversation}
        onNew={handleNewConversation}
      />
      <div className="flex flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-gray-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-900">{personaName}</h2>
        </div>
        {loadingMessages ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-sm text-gray-400">Loading...</p>
          </div>
        ) : (
          <ChatInterface
            key={activeConversationId ?? "new"}
            agentId={agentId}
            conversationId={activeConversationId}
            initialMessages={messages}
            onConversationCreated={handleConversationCreated}
          />
        )}
      </div>
    </div>
  );
}
```

**Step 3: Add Chat button to agent detail page**

In `src/app/dashboard/agents/[id]/page.tsx`, add a Link import and a Chat button next to `AgentControls`:

```typescript
import Link from "next/link";
```

In the header section, add before `<AgentControls>`:

```typescript
<Link
  href={`/dashboard/agents/${agent.id}/chat`}
  className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
>
  Chat
</Link>
```

**Step 4: Run all tests**

Run: `pnpm vitest run`
Expected: All tests pass.

**Step 5: Commit**

```bash
git add src/app/dashboard/agents/\\[id\\]/chat/ src/components/chat-page-client.tsx src/app/dashboard/agents/\\[id\\]/page.tsx
git commit -m "feat: add chat page with conversation sidebar and agent detail link"
```

---

### Task 10: Manual integration test

**Step 1: Run migration and start dev server**

Run: `pnpm prisma migrate dev --name add-chat-models && pnpm prisma generate && pnpm dev`

**Step 2: Test the flow**

1. Navigate to `/dashboard/agents`
2. Click an agent to open its detail page
3. Click the "Chat" button
4. Type a message and hit Send
5. Verify:
   - Text streams in from the agent
   - If agent calls a tool, the ToolCallCard appears
   - Conversation appears in the sidebar
   - Clicking away and back loads the conversation history

**Step 3: Fix any issues found**

**Step 4: Final commit if any fixes made**
