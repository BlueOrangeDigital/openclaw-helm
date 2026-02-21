import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  AuthError: class extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    agentInstance: { findUniqueOrThrow: vi.fn() },
    costEvent: { findMany: vi.fn() },
  },
}));

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

describe("GET /api/costs/agents/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns cost events for own agent (OWNER)", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
      id: "a1",
      costBudget: { toString: () => "10" },
      costSpent: { toString: () => "4.5" },
      costWarningThreshold: { toString: () => "75" },
      costPauseThreshold: { toString: () => "100" },
      persona: { ownerUserId: "u1" },
    } as never);
    vi.mocked(prisma.costEvent.findMany).mockResolvedValue([] as never);

    const req = new NextRequest("http://localhost/api/costs/agents/a1");
    const res = await GET(req, { params: Promise.resolve({ id: "a1" }) });
    expect(res.status).toBe(200);
  });

  it("returns 403 for OWNER accessing another user's agent (IDOR)", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
      id: "a1",
      costBudget: { toString: () => "10" },
      costSpent: { toString: () => "4.5" },
      costWarningThreshold: { toString: () => "75" },
      costPauseThreshold: { toString: () => "100" },
      persona: { ownerUserId: "u2" }, // different owner
    } as never);

    const req = new NextRequest("http://localhost/api/costs/agents/a1");
    const res = await GET(req, { params: Promise.resolve({ id: "a1" }) });
    expect(res.status).toBe(403);
  });

  it("allows ADMIN to access any agent", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
      id: "a1",
      costBudget: { toString: () => "10" },
      costSpent: { toString: () => "4.5" },
      costWarningThreshold: { toString: () => "75" },
      costPauseThreshold: { toString: () => "100" },
      persona: { ownerUserId: "u2" },
    } as never);
    vi.mocked(prisma.costEvent.findMany).mockResolvedValue([] as never);

    const req = new NextRequest("http://localhost/api/costs/agents/a1");
    const res = await GET(req, { params: Promise.resolve({ id: "a1" }) });
    expect(res.status).toBe(200);
  });

  it("returns 403 for VIEWER", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "VIEWER" },
    } as never);

    const req = new NextRequest("http://localhost/api/costs/agents/a1");
    const res = await GET(req, { params: Promise.resolve({ id: "a1" }) });
    expect(res.status).toBe(403);
  });
});
