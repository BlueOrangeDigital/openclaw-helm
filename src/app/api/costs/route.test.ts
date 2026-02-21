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
    agentInstance: { findMany: vi.fn() },
    costEvent: { aggregate: vi.fn() },
  },
}));

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

const makeRequest = (params?: Record<string, string>) => {
  const url = new URL("http://localhost/api/costs");
  if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return new NextRequest(url);
};

describe("GET /api/costs", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 403 for VIEWER role", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "VIEWER" },
    } as never);

    const res = await GET(makeRequest());
    expect(res.status).toBe(403);
  });

  it("returns agent cost data for ADMIN", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findMany).mockResolvedValue([
      {
        id: "a1",
        costBudget: { toString: () => "10" },
        costSpent: { toString: () => "4.5" },
        costWarningThreshold: { toString: () => "75" },
        costPauseThreshold: { toString: () => "100" },
        persona: { name: "Scout", ownerUserId: "u1" },
        workflowTemplate: { name: "ABM BDR" },
      },
    ] as never);
    vi.mocked(prisma.costEvent.aggregate).mockResolvedValue({
      _sum: { inputTokens: 5000, outputTokens: 2000 },
    } as never);

    const res = await GET(makeRequest());
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.agents).toHaveLength(1);
    expect(json.agents[0].agentId).toBe("a1");
    expect(json.summary.totalCost).toBe(4.5);
    expect(json.summary.totalTokens).toBeGreaterThanOrEqual(0);
  });

  it("filters to own agents for OWNER role", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.agentInstance.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.costEvent.aggregate).mockResolvedValue({
      _sum: { inputTokens: 0, outputTokens: 0 },
    } as never);

    await GET(makeRequest());

    expect(prisma.agentInstance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { persona: { ownerUserId: "u1" } },
      }),
    );
  });

  it("returns 403 when non-admin passes userId param", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);

    const res = await GET(makeRequest({ userId: "u2" }));
    expect(res.status).toBe(403);
  });

  it("allows admin to filter by userId", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.agentInstance.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.costEvent.aggregate).mockResolvedValue({
      _sum: { inputTokens: 0, outputTokens: 0 },
    } as never);

    const res = await GET(makeRequest({ userId: "u2" }));
    expect(res.status).toBe(200);
  });

  it("returns 400 for invalid query params", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);

    const res = await GET(makeRequest({ period: "year" }));
    expect(res.status).toBe(400);
  });
});
