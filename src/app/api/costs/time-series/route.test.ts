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

vi.mock("@/server/services/cost-tracking", () => ({
  costTrackingService: {
    getTimeSeries: vi.fn(),
  },
}));

import { requireAuth } from "@/lib/auth";
import { costTrackingService } from "@/server/services/cost-tracking";

const makeRequest = (params?: Record<string, string>) => {
  const url = new URL("http://localhost/api/costs/time-series");
  if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return new NextRequest(url);
};

describe("GET /api/costs/time-series", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns time series data for ADMIN", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "ADMIN" },
    } as never);
    vi.mocked(costTrackingService.getTimeSeries).mockResolvedValue({
      series: [{ date: "2026-02-20", cost: 1.23, tokens: 45000 }],
      total: { cost: 1.23, tokens: 45000 },
    });

    const res = await GET(makeRequest());
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.series).toHaveLength(1);
  });

  it("passes ownerUserId for OWNER role", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(costTrackingService.getTimeSeries).mockResolvedValue({
      series: [],
      total: { cost: 0, tokens: 0 },
    });

    await GET(makeRequest());

    expect(costTrackingService.getTimeSeries).toHaveBeenCalledWith(
      expect.anything(),
      "u1", // ownerUserId passed for OWNER
    );
  });

  it("returns team totals for VIEWER (no agentId/userId filters)", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "VIEWER" },
    } as never);
    vi.mocked(costTrackingService.getTimeSeries).mockResolvedValue({
      series: [],
      total: { cost: 0, tokens: 0 },
    });

    const res = await GET(makeRequest({ agentId: "a1" }));
    // VIEWER should not be able to filter by agentId — gets team totals only
    expect(costTrackingService.getTimeSeries).toHaveBeenCalledWith(
      expect.not.objectContaining({ agentId: "a1" }),
      undefined,
    );
  });
});
