import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "./route";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  requireRoleOneOf: vi.fn(),
  AuthError: class extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock("@/server/services/cost-tracking", () => ({
  costTrackingService: {
    getTeamCosts: vi.fn(),
  },
}));

import { requireRoleOneOf } from "@/lib/auth";
import { costTrackingService } from "@/server/services/cost-tracking";

describe("GET /api/costs/team", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns team costs for ADMIN", async () => {
    vi.mocked(requireRoleOneOf).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(costTrackingService.getTeamCosts).mockResolvedValue({
      users: [{ userId: "u1", name: "Alice", totalCost: 5.0, agentCount: 3, avgCostPerAgent: 1.67 }],
      teamTotal: { cost: 5.0, tokens: 0, activeAgents: 3 },
    });

    const req = new NextRequest("http://localhost/api/costs/team");
    const res = await GET(req);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.users).toHaveLength(1);
  });

  it("returns 403 for non-ADMIN", async () => {
    vi.mocked(requireRoleOneOf).mockRejectedValue(
      Object.assign(new Error("Forbidden"), { status: 403 }),
    );

    const req = new NextRequest("http://localhost/api/costs/team");
    const res = await GET(req);
    expect(res.status).toBe(403);
  });
});
