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

  it("returns 404 for non-existent agent", async () => {
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat/conv-1");
    const res = await GET(req, {
      params: Promise.resolve({ id: "agent-1", conversationId: "conv-1" }),
    });

    expect(res.status).toBe(404);
  });

  it("returns 403 for non-owner non-admin", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "other-user", role: "VIEWER" },
    } as never);
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValue({
      id: "agent-1",
      persona: { ownerUserId: "user-1" },
    } as never);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat/conv-1");
    const res = await GET(req, {
      params: Promise.resolve({ id: "agent-1", conversationId: "conv-1" }),
    });

    expect(res.status).toBe(403);
  });

  it("returns 404 when conversation belongs to different agent", async () => {
    vi.mocked(prisma.agentInstance.findUnique).mockResolvedValue({
      id: "agent-1",
      persona: { ownerUserId: "user-1" },
    } as never);
    vi.mocked(prisma.chatConversation.findUnique).mockResolvedValue({
      id: "conv-1",
      agentInstanceId: "agent-OTHER",
      title: "Test",
      messages: [],
    } as never);

    const req = new NextRequest("http://localhost/api/agents/agent-1/chat/conv-1");
    const res = await GET(req, {
      params: Promise.resolve({ id: "agent-1", conversationId: "conv-1" }),
    });

    expect(res.status).toBe(404);
  });
});
