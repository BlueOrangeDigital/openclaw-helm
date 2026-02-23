import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    agentInstance: { findUnique: vi.fn() },
    chatConversation: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    chatMessage: { create: vi.fn(), findMany: vi.fn() },
    integrationCredential: { findMany: vi.fn() },
    userProfile: { findUnique: vi.fn() },
  },
}));

vi.mock("@anthropic-ai/sdk", () => {
  return {
    default: class MockAnthropic {
      messages = {
        create: vi.fn().mockResolvedValue({
          content: [{ type: "text", text: "Hello from agent" }],
          stop_reason: "end_turn",
          usage: { input_tokens: 100, output_tokens: 50 },
        }),
      };
    },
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

vi.mock("@/server/integrations/credential-store", () => ({
  CredentialStore: class MockCredentialStore {
    retrieve = vi.fn().mockResolvedValue({});
  },
}));

vi.mock("@/server/services/campaign-summary", () => ({
  CampaignSummaryService: class MockCampaignSummaryService {
    getActiveCampaigns = vi.fn().mockResolvedValue([]);
  },
}));

vi.mock("@/server/services/workflow-engine", () => ({
  WorkflowEngine: class MockWorkflowEngine {
    evaluateStage = vi.fn().mockRejectedValue(new Error("no workflow"));
  },
}));

vi.mock("@/server/services/agent-lifecycle", () => ({
  AgentLifecycleService: class MockAgentLifecycleService {},
}));

vi.mock("@/server/services/approval", () => ({
  ApprovalService: class MockApprovalService {},
}));

vi.mock("@/server/services/cost-tracking", () => ({
  CostTrackingService: class MockCostTrackingService {
    recordUsage = vi.fn().mockResolvedValue(undefined);
  },
}));

vi.mock("@/server/services/agent-executor", () => ({
  AgentExecutor: class MockAgentExecutor {
    execute = vi.fn();
  },
}));

vi.mock("@/server/agents/claude-runtime", () => ({
  ClaudeRuntime: class MockClaudeRuntime {},
}));

vi.mock("@/server/agents/tool-provider", () => ({
  ToolProvider: class MockToolProvider {
    getToolsForStage = vi.fn().mockReturnValue([]);
    handleToolCall = vi.fn();
  },
}));

import { POST, GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { NextRequest } from "next/server";

describe("POST /api/agents/[id]/chat", () => {
  const mockAgent = {
    id: "agent-1",
    persona: {
      id: "persona-1",
      name: "Sales Agent",
      ownerUserId: "user-1",
      personalityConfig: { description: "Friendly" },
    },
    workflowTemplate: { id: "wt-1", name: "ABM Campaign" },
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
    vi.mocked(prisma.userProfile.findUnique).mockResolvedValue(null as never);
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

  it("creates a new conversation when no conversationId provided", async () => {
    const req = new NextRequest("http://localhost/api/agents/agent-1/chat", {
      method: "POST",
      body: JSON.stringify({ message: "Hello" }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req, { params: Promise.resolve({ id: "agent-1" }) });
    // Consume the stream to let the ChatService complete
    const reader = res.body!.getReader();
    while (true) {
      const { done } = await reader.read();
      if (done) break;
    }
    expect(prisma.chatConversation.create).toHaveBeenCalled();
  });

  it("returns 403 for non-owner non-admin", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "other-user", role: "VIEWER" },
    } as never);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat", {
      method: "POST",
      body: JSON.stringify({ message: "Hello" }),
      headers: { "Content-Type": "application/json" },
    });

    const res = await POST(req, { params: Promise.resolve({ id: "agent-1" }) });
    expect(res.status).toBe(403);
  });
});

describe("GET /api/agents/[id]/chat", () => {
  const mockAgent = {
    id: "agent-1",
    persona: {
      name: "Sales Agent",
      ownerUserId: "user-1",
      personalityConfig: { description: "Friendly" },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "user-1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValue(mockAgent as never);
  });

  it("returns conversations for the agent", async () => {
    const mockConversations = [
      { id: "conv-1", title: "First chat", createdAt: new Date(), updatedAt: new Date() },
      { id: "conv-2", title: "Second chat", createdAt: new Date(), updatedAt: new Date() },
    ];
    vi.mocked(prisma.chatConversation.findMany).mockResolvedValue(mockConversations as never);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat");
    const res = await GET(req, { params: Promise.resolve({ id: "agent-1" }) });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toHaveLength(2);
    expect(data[0].title).toBe("First chat");
  });

  it("returns 404 for non-existent agent", async () => {
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat");
    const res = await GET(req, { params: Promise.resolve({ id: "agent-1" }) });

    expect(res.status).toBe(404);
  });

  it("returns 403 for non-owner non-admin", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "other-user", role: "VIEWER" },
    } as never);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat");
    const res = await GET(req, { params: Promise.resolve({ id: "agent-1" }) });

    expect(res.status).toBe(403);
  });
});
