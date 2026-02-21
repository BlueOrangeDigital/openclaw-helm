import { describe, it, expect, vi, beforeEach } from "vitest";
import { GoogleAnalyticsAdapter } from "./adapter";

describe("GoogleAnalyticsAdapter", () => {
  let adapter: GoogleAnalyticsAdapter;

  beforeEach(() => {
    adapter = new GoogleAnalyticsAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("google-analytics");
  });

  describe("healthCheck", () => {
    it("returns true when API responds ok", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 200 }));
      const result = await adapter.healthCheck({ accessToken: "test-token" });
      expect(result).toBe(true);
      expect(fetch).toHaveBeenCalledWith(
        "https://analyticsdata.googleapis.com/v1beta/properties:runReport",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer test-token",
          }),
        }),
      );
    });

    it("returns false when API responds with error", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 401 }));
      const result = await adapter.healthCheck({ accessToken: "bad-token" });
      expect(result).toBe(false);
    });

    it("returns false when fetch throws", async () => {
      vi.mocked(fetch).mockRejectedValue(new Error("Network error"));
      const result = await adapter.healthCheck({ accessToken: "token" });
      expect(result).toBe(false);
    });
  });

  describe("callTool", () => {
    beforeEach(async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 200 }));
      await adapter.healthCheck({ accessToken: "test-token" });
    });

    it("routes getPageMetrics correctly", async () => {
      const mockResponse = { rows: [{ dimensionValues: [{ value: "/landing" }] }] };
      vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(mockResponse)));
      const result = await adapter.callTool("getPageMetrics", {
        pageUrl: "/landing",
        dateRange: { startDate: "2026-01-01", endDate: "2026-01-31" },
      });
      expect(result).toEqual(mockResponse);
      expect(fetch).toHaveBeenLastCalledWith(
        "https://analyticsdata.googleapis.com/v1beta/properties:runReport",
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("routes getCampaignMetrics correctly", async () => {
      const mockResponse = { rows: [{ metricValues: [{ value: "100" }] }] };
      vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(mockResponse)));
      const result = await adapter.callTool("getCampaignMetrics", {
        campaignId: "campaign-123",
      });
      expect(result).toEqual(mockResponse);
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown",
      );
    });

    it("throws when API returns error status", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
      await expect(
        adapter.callTool("getPageMetrics", {
          pageUrl: "/test",
          dateRange: { startDate: "2026-01-01", endDate: "2026-01-31" },
        }),
      ).rejects.toThrow("Google Analytics API error: 500");
    });
  });

  describe("getAvailableTools", () => {
    it("returns two tool definitions", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(2);
    });

    it("each tool has required fields", () => {
      const tools = adapter.getAvailableTools();
      for (const tool of tools) {
        expect(tool).toHaveProperty("name");
        expect(tool).toHaveProperty("description");
        expect(tool).toHaveProperty("inputSchema");
      }
    });

    it("includes all expected methods", () => {
      const tools = adapter.getAvailableTools();
      const names = tools.map((t) => t.name);
      expect(names).toContain("getPageMetrics");
      expect(names).toContain("getCampaignMetrics");
    });
  });
});
