import { describe, it, expect, vi, beforeEach } from "vitest";
import { HubSpotAdapter } from "./adapter";

describe("HubSpotAdapter", () => {
  let adapter: HubSpotAdapter;

  beforeEach(() => {
    adapter = new HubSpotAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("hubspot");
  });

  describe("healthCheck", () => {
    it("returns true when API responds ok", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ results: [] })));
      const result = await adapter.healthCheck({ accessToken: "test-token" });
      expect(result).toBe(true);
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
    const credentials = { accessToken: "test-token" };

    it("routes createContact correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ id: "101", properties: {} })),
      );
      const result = await adapter.callTool("createContact", {
        data: { email: "test@example.com" },
      }, credentials);
      expect(result).toEqual({ id: "101", properties: {} });
      expect(fetch).toHaveBeenLastCalledWith(
        "https://api.hubapi.com/crm/v3/objects/contacts",
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("routes updateContact correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ id: "101", properties: {} })),
      );
      const result = await adapter.callTool("updateContact", {
        id: "101",
        data: { firstname: "Updated" },
      }, credentials);
      expect(result).toEqual({ id: "101", properties: {} });
    });

    it("routes getContact correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ id: "101", properties: { email: "a@b.com" } })),
      );
      const result = await adapter.callTool("getContact", { id: "101" }, credentials);
      expect(result).toEqual({ id: "101", properties: { email: "a@b.com" } });
    });

    it("routes createCompany correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ id: "201" })),
      );
      const result = await adapter.callTool("createCompany", {
        data: { name: "Acme" },
      }, credentials);
      expect(result).toEqual({ id: "201" });
    });

    it("routes updateCompany correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ id: "201" })),
      );
      const result = await adapter.callTool("updateCompany", {
        id: "201",
        data: { name: "Acme Inc" },
      }, credentials);
      expect(result).toEqual({ id: "201" });
    });

    it("routes createDeal correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ id: "301" })),
      );
      const result = await adapter.callTool("createDeal", {
        data: { dealname: "Big Deal" },
      }, credentials);
      expect(result).toEqual({ id: "301" });
    });

    it("routes updateDeal correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ id: "301" })),
      );
      const result = await adapter.callTool("updateDeal", {
        id: "301",
        data: { amount: "10000" },
      }, credentials);
      expect(result).toEqual({ id: "301" });
    });

    it("routes enrollInSequence correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ enrollmentId: "e1" })),
      );
      const result = await adapter.callTool("enrollInSequence", {
        contactId: "101",
        sequenceId: "seq-1",
      }, credentials);
      expect(result).toEqual({ enrollmentId: "e1" });
    });

    it("routes getEngagementMetrics correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ results: [{ type: "EMAIL" }] })),
      );
      const result = await adapter.callTool("getEngagementMetrics", {
        contactId: "101",
      }, credentials);
      expect(result).toEqual({ results: [{ type: "EMAIL" }] });
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {}, credentials)).rejects.toThrow(
        "Unknown method: unknown",
      );
    });

    it("throws when API returns error status", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
      await expect(
        adapter.callTool("getContact", { id: "101" }, credentials),
      ).rejects.toThrow("HubSpot API error: 500");
    });
  });

  describe("getAvailableTools", () => {
    it("returns nine tool definitions", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(9);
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
      expect(names).toContain("createContact");
      expect(names).toContain("updateContact");
      expect(names).toContain("getContact");
      expect(names).toContain("createCompany");
      expect(names).toContain("updateCompany");
      expect(names).toContain("createDeal");
      expect(names).toContain("updateDeal");
      expect(names).toContain("enrollInSequence");
      expect(names).toContain("getEngagementMetrics");
    });
  });
});
