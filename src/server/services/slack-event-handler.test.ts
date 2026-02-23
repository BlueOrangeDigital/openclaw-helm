import { describe, it, expect, vi, beforeEach } from "vitest";
import { SlackEventHandler } from "./slack-event-handler";
import type { ChatCallbacks } from "./chat-service";

// --- Hoisted mocks ---
const {
  mockPostMessage,
  mockUpdate,
  mockReactionsAdd,
  mockReactionsRemove,
  mockUsersInfo,
  mockPostEphemeral,
} = vi.hoisted(() => ({
  mockPostMessage: vi.fn(),
  mockUpdate: vi.fn(),
  mockReactionsAdd: vi.fn(),
  mockReactionsRemove: vi.fn(),
  mockUsersInfo: vi.fn(),
  mockPostEphemeral: vi.fn(),
}));

vi.mock("@slack/web-api", () => ({
  WebClient: class {
    chat = {
      postMessage: mockPostMessage,
      update: mockUpdate,
      postEphemeral: mockPostEphemeral,
    };
    reactions = {
      add: mockReactionsAdd,
      remove: mockReactionsRemove,
    };
    users = {
      info: mockUsersInfo,
    };
  },
}));

// --- Mock dependencies ---
const mockPrisma = {
  slackUserMapping: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  slackThreadMapping: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  chatConversation: {
    create: vi.fn(),
  },
  user: {
    findFirst: vi.fn(),
  },
};

const mockChatService = {
  processMessage: vi.fn(),
};

const mockCredentialStore = {
  decrypt: vi.fn(),
};

// --- Test data ---
const mockSlackApp = {
  id: "slack-app-1",
  personaId: "persona-1",
  slackAppId: "A123",
  clientId: "client-id",
  clientSecret: "client-secret",
  signingSecret: "signing-secret",
  botToken: "encrypted-bot-token",
  botUserId: "U_BOT",
  channelId: "C123",
  channelName: "general",
  status: "ACTIVE" as const,
  persona: {
    id: "persona-1",
    name: "Test Persona",
    ownerUserId: "user-1",
    personalityConfig: {},
  },
};

const mockEvent = {
  type: "message" as const,
  user: "U_HUMAN",
  text: "Hello bot!",
  channel: "C123",
  ts: "1234567890.123456",
};

const mockTeamId = "T123";

describe("SlackEventHandler", () => {
  let handler: SlackEventHandler;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCredentialStore.decrypt.mockReturnValue("xoxb-decrypted-token");
    mockPostMessage.mockResolvedValue({ ok: true, ts: "1234567890.999999" });
    mockUpdate.mockResolvedValue({ ok: true });
    mockReactionsAdd.mockResolvedValue({ ok: true });
    mockReactionsRemove.mockResolvedValue({ ok: true });
    mockPostEphemeral.mockResolvedValue({ ok: true });

    handler = new SlackEventHandler(
      mockPrisma as unknown as Parameters<typeof SlackEventHandler.prototype.handleMessage>[0] extends never ? never : ConstructorParameters<typeof SlackEventHandler>[0],
      mockChatService as unknown as ConstructorParameters<typeof SlackEventHandler>[1],
      mockCredentialStore as unknown as ConstructorParameters<typeof SlackEventHandler>[2],
    );
  });

  describe("user resolution", () => {
    it("resolves Slack user from SlackUserMapping cache", async () => {
      mockPrisma.slackUserMapping.findUnique.mockResolvedValue({
        id: "mapping-1",
        slackUserId: "U_HUMAN",
        slackWorkspaceId: "T123",
        userId: "user-1",
        slackEmail: "human@example.com",
      });
      mockPrisma.slackThreadMapping.findFirst.mockResolvedValue(null);
      mockPrisma.chatConversation.create.mockResolvedValue({
        id: "conv-1",
        title: "Hello bot!",
      });
      mockPrisma.slackThreadMapping.create.mockResolvedValue({
        id: "thread-mapping-1",
      });
      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("Hi there!");
          callbacks.onDone({ conversationId: "conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      expect(mockPrisma.slackUserMapping.findUnique).toHaveBeenCalledWith({
        where: {
          slackUserId_slackWorkspaceId: {
            slackUserId: "U_HUMAN",
            slackWorkspaceId: "T123",
          },
        },
      });
      // Should NOT call users.info since cache hit
      expect(mockUsersInfo).not.toHaveBeenCalled();
    });

    it("resolves Slack user via users.info on cache miss and creates cache record", async () => {
      mockPrisma.slackUserMapping.findUnique.mockResolvedValue(null);
      mockUsersInfo.mockResolvedValue({
        ok: true,
        user: {
          id: "U_HUMAN",
          profile: { email: "human@example.com" },
        },
      });
      mockPrisma.user.findFirst.mockResolvedValue({
        id: "user-1",
        email: "human@example.com",
      });
      mockPrisma.slackUserMapping.create.mockResolvedValue({
        id: "mapping-1",
        slackUserId: "U_HUMAN",
        slackWorkspaceId: "T123",
        userId: "user-1",
        slackEmail: "human@example.com",
      });
      mockPrisma.slackThreadMapping.findFirst.mockResolvedValue(null);
      mockPrisma.chatConversation.create.mockResolvedValue({
        id: "conv-1",
        title: "Hello bot!",
      });
      mockPrisma.slackThreadMapping.create.mockResolvedValue({
        id: "thread-mapping-1",
      });
      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("Hi!");
          callbacks.onDone({ conversationId: "conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      expect(mockUsersInfo).toHaveBeenCalledWith({ user: "U_HUMAN" });
      expect(mockPrisma.slackUserMapping.create).toHaveBeenCalledWith({
        data: {
          slackUserId: "U_HUMAN",
          slackWorkspaceId: "T123",
          userId: "user-1",
          slackEmail: "human@example.com",
        },
      });
    });

    it("posts ephemeral rejection for unknown Helm user", async () => {
      mockPrisma.slackUserMapping.findUnique.mockResolvedValue(null);
      mockUsersInfo.mockResolvedValue({
        ok: true,
        user: {
          id: "U_HUMAN",
          profile: { email: "unknown@example.com" },
        },
      });
      mockPrisma.user.findFirst.mockResolvedValue(null);

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      expect(mockPostEphemeral).toHaveBeenCalledWith({
        channel: "C123",
        user: "U_HUMAN",
        text: expect.stringContaining("not linked"),
      });
      expect(mockChatService.processMessage).not.toHaveBeenCalled();
    });

    it("posts ephemeral message when users.info fails", async () => {
      mockPrisma.slackUserMapping.findUnique.mockResolvedValue(null);
      mockUsersInfo.mockRejectedValue(new Error("Slack API error"));

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      expect(mockPostEphemeral).toHaveBeenCalledWith({
        channel: "C123",
        user: "U_HUMAN",
        text: expect.stringContaining("resolve your identity"),
      });
      expect(mockChatService.processMessage).not.toHaveBeenCalled();
    });
  });

  describe("conversation resolution", () => {
    beforeEach(() => {
      // Default: user is resolved from cache
      mockPrisma.slackUserMapping.findUnique.mockResolvedValue({
        id: "mapping-1",
        slackUserId: "U_HUMAN",
        slackWorkspaceId: "T123",
        userId: "user-1",
        slackEmail: "human@example.com",
      });
    });

    it("finds existing conversation from SlackThreadMapping", async () => {
      const eventWithThread = {
        ...mockEvent,
        thread_ts: "1234567890.000001",
      };
      mockPrisma.slackThreadMapping.findFirst.mockResolvedValue({
        id: "thread-mapping-1",
        slackAppId: "slack-app-1",
        threadTs: "1234567890.000001",
        channelId: "C123",
        conversationId: "existing-conv-1",
      });
      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("Response");
          callbacks.onDone({ conversationId: "existing-conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, eventWithThread, mockTeamId);

      expect(mockPrisma.slackThreadMapping.findFirst).toHaveBeenCalledWith({
        where: {
          slackAppId: "slack-app-1",
          threadTs: "1234567890.000001",
          channelId: "C123",
        },
      });
      expect(mockChatService.processMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          conversationId: "existing-conv-1",
        }),
        expect.anything(),
      );
    });

    it("creates new conversation + mapping for new channel message", async () => {
      mockPrisma.slackThreadMapping.findFirst.mockResolvedValue(null);
      mockPrisma.chatConversation.create.mockResolvedValue({
        id: "new-conv-1",
        title: "Hello bot!",
      });
      mockPrisma.slackThreadMapping.create.mockResolvedValue({
        id: "new-thread-mapping-1",
      });
      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("Reply");
          callbacks.onDone({ conversationId: "new-conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      expect(mockPrisma.chatConversation.create).toHaveBeenCalledWith({
        data: {
          personaId: "persona-1",
          userId: "user-1",
          title: expect.stringContaining("Hello bot!"),
        },
      });
      // Thread mapping is created after first message is posted
      expect(mockPrisma.slackThreadMapping.create).toHaveBeenCalled();
    });

    it("creates new conversation + mapping for DM", async () => {
      const dmEvent = {
        ...mockEvent,
        channel: "D_DM_CHANNEL",
        channel_type: "im",
      };
      mockPrisma.slackThreadMapping.findFirst.mockResolvedValue(null);
      mockPrisma.chatConversation.create.mockResolvedValue({
        id: "dm-conv-1",
        title: "Hello bot!",
      });
      mockPrisma.slackThreadMapping.create.mockResolvedValue({
        id: "dm-thread-mapping-1",
      });
      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("DM reply");
          callbacks.onDone({ conversationId: "dm-conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, dmEvent, mockTeamId);

      expect(mockPrisma.chatConversation.create).toHaveBeenCalledWith({
        data: {
          personaId: "persona-1",
          userId: "user-1",
          title: expect.stringContaining("Hello bot!"),
        },
      });
    });
  });

  describe("ChatService integration and Slack messaging", () => {
    beforeEach(() => {
      mockPrisma.slackUserMapping.findUnique.mockResolvedValue({
        id: "mapping-1",
        slackUserId: "U_HUMAN",
        slackWorkspaceId: "T123",
        userId: "user-1",
        slackEmail: "human@example.com",
      });
      mockPrisma.slackThreadMapping.findFirst.mockResolvedValue(null);
      mockPrisma.chatConversation.create.mockResolvedValue({
        id: "conv-1",
        title: "Hello bot!",
      });
      mockPrisma.slackThreadMapping.create.mockResolvedValue({
        id: "thread-mapping-1",
      });
    });

    it("calls ChatService.processMessage with correct persona context", async () => {
      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("Response");
          callbacks.onDone({ conversationId: "conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      expect(mockChatService.processMessage).toHaveBeenCalledWith(
        {
          personaId: "persona-1",
          agentInstanceId: null,
          conversationId: "conv-1",
          userId: "user-1",
          message: "Hello bot!",
        },
        expect.objectContaining({
          onTextChunk: expect.any(Function),
          onToolCall: expect.any(Function),
          onToolResult: expect.any(Function),
          onToolError: expect.any(Function),
          onDone: expect.any(Function),
        }),
      );
    });

    it("posts first text chunk as new message in thread", async () => {
      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("First chunk");
          callbacks.onDone({ conversationId: "conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      expect(mockPostMessage).toHaveBeenCalledWith({
        channel: "C123",
        thread_ts: "1234567890.123456",
        text: "First chunk",
      });
    });

    it("updates message with subsequent chunks (debounced)", async () => {
      mockPostMessage.mockResolvedValue({ ok: true, ts: "1234567890.999999" });

      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("First chunk");
          // Wait for postMessage to resolve
          await new Promise((r) => setTimeout(r, 10));
          callbacks.onTextChunk(" second chunk");
          callbacks.onTextChunk(" third chunk");
          callbacks.onDone({ conversationId: "conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      // First chunk creates new message
      expect(mockPostMessage).toHaveBeenCalledTimes(1);
      // Final update in onDone
      expect(mockUpdate).toHaveBeenCalledWith({
        channel: "C123",
        ts: "1234567890.999999",
        text: "First chunk second chunk third chunk",
      });
    });

    it("adds wrench reaction on tool call, removes on result", async () => {
      mockPostMessage.mockResolvedValue({ ok: true, ts: "1234567890.999999" });

      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("Thinking...");
          await new Promise((r) => setTimeout(r, 10));
          callbacks.onToolCall("web-research.search", { query: "test" });
          callbacks.onToolResult("web-research.search", { results: [] });
          callbacks.onTextChunk(" Done!");
          callbacks.onDone({ conversationId: "conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      expect(mockReactionsAdd).toHaveBeenCalledWith({
        channel: "C123",
        timestamp: "1234567890.123456",
        name: "wrench",
      });
      expect(mockReactionsRemove).toHaveBeenCalledWith({
        channel: "C123",
        timestamp: "1234567890.123456",
        name: "wrench",
      });
    });

    it("posts tool error as thread reply", async () => {
      mockPostMessage.mockResolvedValue({ ok: true, ts: "1234567890.999999" });

      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("Let me try...");
          await new Promise((r) => setTimeout(r, 10));
          callbacks.onToolCall("apollo.search", { query: "test" });
          callbacks.onToolError("apollo.search", "API rate limited");
          callbacks.onTextChunk(" Encountered an error.");
          callbacks.onDone({ conversationId: "conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      // Tool error posted as separate thread reply
      expect(mockPostMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channel: "C123",
          thread_ts: "1234567890.123456",
          text: expect.stringContaining("apollo.search"),
        }),
      );
    });

    it("posts final message with checkmark on done", async () => {
      mockPostMessage.mockResolvedValue({ ok: true, ts: "1234567890.999999" });

      mockChatService.processMessage.mockImplementation(
        async (_input: unknown, callbacks: ChatCallbacks) => {
          callbacks.onTextChunk("Complete response");
          await new Promise((r) => setTimeout(r, 10));
          callbacks.onDone({ conversationId: "conv-1", tokensUsed: { input: 10, output: 20 } });
        },
      );

      await handler.handleMessage(mockSlackApp as never, mockEvent, mockTeamId);

      // Final update with full text
      expect(mockUpdate).toHaveBeenCalledWith({
        channel: "C123",
        ts: "1234567890.999999",
        text: "Complete response",
      });
      // Checkmark reaction
      expect(mockReactionsAdd).toHaveBeenCalledWith({
        channel: "C123",
        timestamp: "1234567890.123456",
        name: "white_check_mark",
      });
    });
  });
});
