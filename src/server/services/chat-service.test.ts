import { describe, it, expect, vi, beforeEach } from "vitest";
import { ChatService } from "./chat-service";
import type { ChatCallbacks, ProcessMessageInput } from "./chat-service";
import type { ToolProvider } from "@/server/agents/tool-provider";
import type { CostTrackingService } from "@/server/services/cost-tracking";
import type { AgentExecutor } from "@/server/services/agent-executor";

// --- Mock factories ---

function createMockPrisma() {
  return {
    agentInstance: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    persona: {
      findUnique: vi.fn(),
    },
    chatConversation: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    chatMessage: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    integrationCredential: {
      findMany: vi.fn(),
    },
    userProfile: {
      findUnique: vi.fn(),
    },
  };
}

function createMockToolProvider() {
  return {
    getToolsForStage: vi.fn().mockReturnValue([]),
    handleToolCall: vi.fn(),
  } as unknown as ToolProvider;
}

function createMockCostTrackingService() {
  return {
    recordUsage: vi.fn().mockResolvedValue(undefined),
  } as unknown as CostTrackingService;
}

function createMockAgentExecutor() {
  return {
    execute: vi.fn(),
  } as unknown as AgentExecutor;
}

function createMockCallbacks(): ChatCallbacks {
  return {
    onTextChunk: vi.fn(),
    onToolCall: vi.fn(),
    onToolResult: vi.fn(),
    onToolError: vi.fn(),
    onDone: vi.fn(),
  };
}

// Mock the Anthropic client
const mockCreate = vi.fn();
vi.mock("@anthropic-ai/sdk", () => {
  return {
    default: class {
      messages = { create: mockCreate };
    },
  };
});

// Mock buildChatSystemPrompt
vi.mock("@/server/agents/chat-prompt-builder", () => ({
  buildChatSystemPrompt: vi.fn().mockReturnValue("mock system prompt"),
}));

// Mock registry-setup
vi.mock("@/server/integrations/registry-setup", () => ({
  createDefaultRegistry: vi.fn().mockReturnValue({
    getAdapter: vi.fn().mockReturnValue({
      getAvailableTools: vi.fn().mockReturnValue([]),
    }),
  }),
}));

// Mock CredentialStore
vi.mock("@/server/integrations/credential-store", () => ({
  CredentialStore: vi.fn(),
}));

// Mock workflow services
const mockEvaluateStage = vi.fn().mockResolvedValue({
  action: "EXECUTE",
  stage: {
    name: "research",
    description: "Research stage",
    tools: [],
    promptTemplate: "Do research",
    successCriteria: "Found info",
  },
});

vi.mock("@/server/services/workflow-engine", () => {
  return {
    WorkflowEngine: class {
      evaluateStage = mockEvaluateStage;
    },
  };
});

vi.mock("@/server/services/agent-lifecycle", () => {
  return { AgentLifecycleService: class {} };
});

vi.mock("@/server/services/approval", () => {
  return { ApprovalService: class {} };
});

const mockGetActiveCampaigns = vi.fn().mockResolvedValue([]);
vi.mock("@/server/services/campaign-summary", () => {
  return {
    CampaignSummaryService: class {
      getActiveCampaigns = mockGetActiveCampaigns;
    },
  };
});

// --- Shared fixtures ---

const AGENT_ID = "agent-123";
const USER_ID = "user-456";
const PERSONA_ID = "persona-789";
const CONV_ID = "conv-001";
const WORKFLOW_TEMPLATE_ID = "wt-001";

function makeAgent(overrides?: Record<string, unknown>) {
  return {
    id: AGENT_ID,
    currentStage: "research",
    stageContext: {},
    state: "RUNNING",
    persona: {
      id: PERSONA_ID,
      name: "Sales Agent",
      ownerUserId: USER_ID,
      personalityConfig: { description: "A helpful sales agent" },
    },
    workflowTemplate: {
      id: WORKFLOW_TEMPLATE_ID,
      name: "Sales Workflow",
    },
    ...overrides,
  };
}

function textResponse(text: string, inputTokens = 100, outputTokens = 50) {
  return {
    content: [{ type: "text", text }],
    usage: { input_tokens: inputTokens, output_tokens: outputTokens },
    stop_reason: "end_turn",
  };
}

function toolUseResponse(
  toolName: string,
  toolInput: Record<string, unknown>,
  toolId = "tool-use-1",
  inputTokens = 80,
  outputTokens = 40,
) {
  return {
    content: [
      { type: "tool_use", id: toolId, name: toolName, input: toolInput },
    ],
    usage: { input_tokens: inputTokens, output_tokens: outputTokens },
    stop_reason: "tool_use",
  };
}

function mixedResponse(
  text: string,
  toolName: string,
  toolInput: Record<string, unknown>,
  toolId = "tool-use-1",
) {
  return {
    content: [
      { type: "text", text },
      { type: "tool_use", id: toolId, name: toolName, input: toolInput },
    ],
    usage: { input_tokens: 80, output_tokens: 40 },
    stop_reason: "tool_use",
  };
}

// --- Tests ---

describe("ChatService", () => {
  let prisma: ReturnType<typeof createMockPrisma>;
  let toolProvider: ToolProvider;
  let costTracking: CostTrackingService;
  let agentExecutor: AgentExecutor;
  let service: ChatService;
  let callbacks: ChatCallbacks;

  beforeEach(() => {
    vi.clearAllMocks();
    prisma = createMockPrisma();
    toolProvider = createMockToolProvider();
    costTracking = createMockCostTrackingService();
    agentExecutor = createMockAgentExecutor();
    callbacks = createMockCallbacks();

    service = new ChatService(
      prisma as never,
      toolProvider,
      costTracking,
      agentExecutor,
    );

    // Default prisma mocks
    prisma.agentInstance.findUnique.mockResolvedValue(makeAgent());
    prisma.chatConversation.create.mockResolvedValue({ id: CONV_ID });
    prisma.chatMessage.create.mockResolvedValue({});
    prisma.chatMessage.findMany.mockResolvedValue([]);
    prisma.integrationCredential.findMany.mockResolvedValue([]);
    prisma.userProfile.findUnique.mockResolvedValue(null);
  });

  function defaultInput(overrides?: Partial<ProcessMessageInput>): ProcessMessageInput {
    return {
      personaId: PERSONA_ID,
      agentInstanceId: AGENT_ID,
      conversationId: null,
      userId: USER_ID,
      message: "Hello there",
      ...overrides,
    };
  }

  describe("processMessage fires onTextChunk callbacks for text content", () => {
    it("should fire onTextChunk for a simple text response", async () => {
      mockCreate.mockResolvedValueOnce(textResponse("Hello! How can I help?"));

      await service.processMessage(defaultInput(), callbacks);

      expect(callbacks.onTextChunk).toHaveBeenCalledWith("Hello! How can I help?");
    });

    it("should fire onTextChunk for each text block across iterations", async () => {
      // First call returns tool_use, second returns text
      mockCreate
        .mockResolvedValueOnce(mixedResponse("Let me check...", "slack__postMessage", { channel: "C1", text: "hi" }))
        .mockResolvedValueOnce(textResponse("Done! I posted the message."));

      (toolProvider.handleToolCall as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true });

      await service.processMessage(defaultInput(), callbacks);

      expect(callbacks.onTextChunk).toHaveBeenCalledWith("Let me check...");
      expect(callbacks.onTextChunk).toHaveBeenCalledWith("Done! I posted the message.");
    });
  });

  describe("conversation management", () => {
    it("creates new conversation when conversationId is null", async () => {
      mockCreate.mockResolvedValueOnce(textResponse("Hi"));

      await service.processMessage(defaultInput({ conversationId: null }), callbacks);

      expect(prisma.chatConversation.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: USER_ID,
          title: "Hello there",
        }),
      });
      expect(callbacks.onDone).toHaveBeenCalledWith(
        expect.objectContaining({ conversationId: CONV_ID }),
      );
    });

    it("uses existing conversation when conversationId is provided", async () => {
      prisma.chatConversation.findUnique.mockResolvedValue({
        id: CONV_ID,
        agentInstanceId: AGENT_ID,
        userId: USER_ID,
      });
      mockCreate.mockResolvedValueOnce(textResponse("Hi"));

      await service.processMessage(
        defaultInput({ conversationId: CONV_ID }),
        callbacks,
      );

      expect(prisma.chatConversation.create).not.toHaveBeenCalled();
      expect(prisma.chatConversation.findUnique).toHaveBeenCalledWith({
        where: { id: CONV_ID },
      });
    });

    it("throws when existing conversation not found", async () => {
      prisma.chatConversation.findUnique.mockResolvedValue(null);

      await expect(
        service.processMessage(
          defaultInput({ conversationId: "nonexistent" }),
          callbacks,
        ),
      ).rejects.toThrow("Conversation not found");
    });

    it("throws when conversation belongs to wrong agent", async () => {
      prisma.chatConversation.findUnique.mockResolvedValue({
        id: CONV_ID,
        agentInstanceId: "other-agent",
        userId: USER_ID,
      });

      await expect(
        service.processMessage(
          defaultInput({ conversationId: CONV_ID }),
          callbacks,
        ),
      ).rejects.toThrow("Conversation not found");
    });

    it("throws when conversation belongs to wrong user", async () => {
      prisma.chatConversation.findUnique.mockResolvedValue({
        id: CONV_ID,
        agentInstanceId: AGENT_ID,
        userId: "other-user",
      });

      await expect(
        service.processMessage(
          defaultInput({ conversationId: CONV_ID }),
          callbacks,
        ),
      ).rejects.toThrow("Conversation not found");
    });
  });

  describe("tool call handling", () => {
    it("fires onToolCall and onToolResult for tool use responses", async () => {
      mockCreate
        .mockResolvedValueOnce(
          toolUseResponse("slack__postMessage", { channel: "C1", text: "hi" }),
        )
        .mockResolvedValueOnce(textResponse("Message sent!"));

      (toolProvider.handleToolCall as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
        ts: "123",
      });

      await service.processMessage(defaultInput(), callbacks);

      expect(callbacks.onToolCall).toHaveBeenCalledWith("slack.postMessage", {
        channel: "C1",
        text: "hi",
      });
      expect(callbacks.onToolResult).toHaveBeenCalledWith("slack.postMessage", {
        ok: true,
        ts: "123",
      });
    });

    it("fires onToolError when a tool call fails", async () => {
      mockCreate
        .mockResolvedValueOnce(
          toolUseResponse("slack__postMessage", { channel: "C1", text: "hi" }),
        )
        .mockResolvedValueOnce(textResponse("Sorry, I couldn't send that."));

      (toolProvider.handleToolCall as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error("channel_not_found"),
      );

      await service.processMessage(defaultInput(), callbacks);

      expect(callbacks.onToolError).toHaveBeenCalledWith(
        "slack.postMessage",
        "channel_not_found",
      );
    });
  });

  describe("onDone callback", () => {
    it("fires onDone with conversationId and tokensUsed", async () => {
      mockCreate.mockResolvedValueOnce(textResponse("Hello!", 200, 100));

      await service.processMessage(defaultInput(), callbacks);

      expect(callbacks.onDone).toHaveBeenCalledWith({
        conversationId: CONV_ID,
        tokensUsed: { input: 200, output: 100 },
      });
    });

    it("accumulates tokens across multiple iterations", async () => {
      mockCreate
        .mockResolvedValueOnce(
          toolUseResponse("slack__postMessage", { channel: "C1" }, "t1", 100, 50),
        )
        .mockResolvedValueOnce(textResponse("Done.", 120, 60));

      (toolProvider.handleToolCall as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true });

      await service.processMessage(defaultInput(), callbacks);

      expect(callbacks.onDone).toHaveBeenCalledWith({
        conversationId: CONV_ID,
        tokensUsed: { input: 220, output: 110 },
      });
    });
  });

  describe("message persistence", () => {
    it("persists user message and assistant message to ChatMessage", async () => {
      mockCreate.mockResolvedValueOnce(textResponse("Hello!"));

      await service.processMessage(defaultInput(), callbacks);

      // User message persisted
      expect(prisma.chatMessage.create).toHaveBeenCalledWith({
        data: {
          conversationId: CONV_ID,
          role: "user",
          content: "Hello there",
        },
      });

      // Assistant message persisted
      expect(prisma.chatMessage.create).toHaveBeenCalledWith({
        data: {
          conversationId: CONV_ID,
          role: "assistant",
          content: "Hello!",
          toolCalls: [],
          tokensUsed: { input: 100, output: 50 },
        },
      });
    });

    it("persists tool calls in assistant message", async () => {
      mockCreate
        .mockResolvedValueOnce(
          toolUseResponse("slack__postMessage", { channel: "C1", text: "hi" }),
        )
        .mockResolvedValueOnce(textResponse("Done!"));

      (toolProvider.handleToolCall as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        ok: true,
      });

      await service.processMessage(defaultInput(), callbacks);

      const assistantCall = (prisma.chatMessage.create as ReturnType<typeof vi.fn>).mock.calls.find(
        (call: unknown[]) => (call[0] as { data: { role: string } }).data.role === "assistant",
      );
      expect(assistantCall).toBeDefined();
      const toolCalls = assistantCall![0].data.toolCalls;
      expect(toolCalls).toHaveLength(1);
      expect(toolCalls[0].name).toBe("slack.postMessage");
    });
  });

  describe("cost tracking", () => {
    it("records cost events via CostTrackingService", async () => {
      mockCreate.mockResolvedValueOnce(textResponse("Hello!", 200, 100));

      await service.processMessage(defaultInput(), callbacks);

      expect(costTracking.recordUsage).toHaveBeenCalledWith(
        AGENT_ID,
        expect.any(Number),
        {
          userId: USER_ID,
          workflowTemplateId: WORKFLOW_TEMPLATE_ID,
          stageName: "chat",
          inputTokens: 200,
          outputTokens: 100,
        },
      );
    });

    it("does not break when cost tracking fails", async () => {
      mockCreate.mockResolvedValueOnce(textResponse("Hello!"));
      (costTracking.recordUsage as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error("DB error"),
      );

      await service.processMessage(defaultInput(), callbacks);

      // Should still fire onDone
      expect(callbacks.onDone).toHaveBeenCalled();
    });
  });

  describe("MAX_ITERATIONS limit", () => {
    it("limits iterations to 10", async () => {
      // Return tool_use every time to force iteration
      for (let i = 0; i < 10; i++) {
        mockCreate.mockResolvedValueOnce(
          toolUseResponse("slack__postMessage", { channel: "C1" }, `t${i}`),
        );
        (toolProvider.handleToolCall as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true });
      }

      await service.processMessage(defaultInput(), callbacks);

      // Should have called create exactly 10 times (MAX_ITERATIONS)
      expect(mockCreate).toHaveBeenCalledTimes(10);
      // Should still fire onDone
      expect(callbacks.onDone).toHaveBeenCalled();
    });
  });

  describe("general persona chat (agentInstanceId null)", () => {
    it("loads persona directly when agentInstanceId is null", async () => {
      prisma.persona = { findUnique: vi.fn() } as never;
      (prisma.persona as { findUnique: ReturnType<typeof vi.fn> }).findUnique.mockResolvedValue({
        id: PERSONA_ID,
        name: "General Persona",
        ownerUserId: USER_ID,
        personalityConfig: { description: "General assistant" },
      });
      prisma.chatConversation.create.mockResolvedValue({ id: CONV_ID });
      mockCreate.mockResolvedValueOnce(textResponse("Hi from persona!"));

      await service.processMessage(
        defaultInput({ agentInstanceId: null }),
        callbacks,
      );

      expect((prisma.persona as { findUnique: ReturnType<typeof vi.fn> }).findUnique).toHaveBeenCalledWith({
        where: { id: PERSONA_ID },
      });
      expect(callbacks.onDone).toHaveBeenCalled();
    });

    it("creates conversation with personaId when agentInstanceId is null", async () => {
      prisma.persona = { findUnique: vi.fn() } as never;
      (prisma.persona as { findUnique: ReturnType<typeof vi.fn> }).findUnique.mockResolvedValue({
        id: PERSONA_ID,
        name: "General Persona",
        ownerUserId: USER_ID,
        personalityConfig: { description: "General assistant" },
      });
      prisma.chatConversation.create.mockResolvedValue({ id: CONV_ID });
      mockCreate.mockResolvedValueOnce(textResponse("Hi!"));

      await service.processMessage(
        defaultInput({ agentInstanceId: null }),
        callbacks,
      );

      expect(prisma.chatConversation.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          personaId: PERSONA_ID,
          userId: USER_ID,
        }),
      });
    });

    it("throws when persona not found for general chat", async () => {
      prisma.persona = { findUnique: vi.fn() } as never;
      (prisma.persona as { findUnique: ReturnType<typeof vi.fn> }).findUnique.mockResolvedValue(null);

      await expect(
        service.processMessage(
          defaultInput({ agentInstanceId: null }),
          callbacks,
        ),
      ).rejects.toThrow("Persona not found");
    });
  });

  describe("user profile in system prompt", () => {
    it("includes user profile in system prompt", async () => {
      const { buildChatSystemPrompt } = await import("@/server/agents/chat-prompt-builder");

      prisma.userProfile.findUnique.mockResolvedValue({
        title: "VP Sales",
        company: "Acme Corp",
        companyDescription: "Widget company",
        tone: "professional",
        formalityLevel: "formal",
        preferredSignOff: "Best regards",
        writingStyleSummary: "Concise and direct",
      });

      mockCreate.mockResolvedValueOnce(textResponse("Hello!"));

      await service.processMessage(defaultInput(), callbacks);

      expect(buildChatSystemPrompt).toHaveBeenCalledWith(
        expect.objectContaining({
          userProfile: expect.objectContaining({
            title: "VP Sales",
            company: "Acme Corp",
          }),
        }),
      );
    });
  });

  describe("active campaigns summary in system prompt", () => {
    it("includes active campaigns summary in system prompt", async () => {
      const { buildChatSystemPrompt } = await import("@/server/agents/chat-prompt-builder");

      mockCreate.mockResolvedValueOnce(textResponse("Hello!"));

      await service.processMessage(defaultInput(), callbacks);

      expect(buildChatSystemPrompt).toHaveBeenCalledWith(
        expect.objectContaining({
          activeCampaigns: expect.any(Array),
        }),
      );
    });
  });

  describe("start_workflow_stage special tool", () => {
    it("handles start_workflow_stage tool by delegating to agentExecutor", async () => {
      mockCreate
        .mockResolvedValueOnce(
          toolUseResponse("start_workflow_stage", { confirmation: "user confirmed" }),
        )
        .mockResolvedValueOnce(textResponse("Stage executed successfully!"));

      (agentExecutor.execute as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        output: "Stage completed",
        toolCalls: [{ name: "slack.postMessage", input: { channel: "C1" } }],
      });

      prisma.agentInstance.findUniqueOrThrow.mockResolvedValueOnce({
        currentStage: "outreach",
        stageContext: {},
      });

      await service.processMessage(defaultInput(), callbacks);

      expect(agentExecutor.execute).toHaveBeenCalledWith(AGENT_ID);
      expect(callbacks.onToolCall).toHaveBeenCalledWith("start_workflow_stage", {
        confirmation: "user confirmed",
      });
      expect(callbacks.onToolResult).toHaveBeenCalledWith(
        "start_workflow_stage",
        expect.objectContaining({ success: true }),
      );
    });

    it("handles start_workflow_stage errors", async () => {
      mockCreate
        .mockResolvedValueOnce(
          toolUseResponse("start_workflow_stage", { confirmation: "go" }),
        )
        .mockResolvedValueOnce(textResponse("Sorry, the stage failed."));

      (agentExecutor.execute as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error("Agent is not in RUNNING state"),
      );

      await service.processMessage(defaultInput(), callbacks);

      expect(callbacks.onToolCall).toHaveBeenCalledWith("start_workflow_stage", {
        confirmation: "go",
      });
      expect(callbacks.onToolError).toHaveBeenCalledWith(
        "start_workflow_stage",
        "Agent is not in RUNNING state",
      );
    });
  });

  describe("error handling", () => {
    it("throws when agent not found", async () => {
      prisma.agentInstance.findUnique.mockResolvedValue(null);

      await expect(
        service.processMessage(defaultInput(), callbacks),
      ).rejects.toThrow("Agent not found");
    });
  });

  describe("message history loading", () => {
    it("loads existing messages and passes them to Claude", async () => {
      prisma.chatConversation.findUnique.mockResolvedValue({
        id: CONV_ID,
        agentInstanceId: AGENT_ID,
        userId: USER_ID,
      });
      prisma.chatMessage.findMany.mockResolvedValue([
        { role: "user", content: "Previous message" },
        { role: "assistant", content: "Previous response" },
        { role: "user", content: "Hello there" },
      ]);
      mockCreate.mockResolvedValueOnce(textResponse("Response"));

      await service.processMessage(
        defaultInput({ conversationId: CONV_ID }),
        callbacks,
      );

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          messages: [
            { role: "user", content: "Previous message" },
            { role: "assistant", content: "Previous response" },
            { role: "user", content: "Hello there" },
          ],
        }),
      );
    });
  });
});
