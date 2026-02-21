import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApolloAdapter } from "./adapter";

describe("ApolloAdapter", () => {
  let adapter: ApolloAdapter;

  beforeEach(() => {
    adapter = new ApolloAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("apollo");
  });

  describe("healthCheck", () => {
    it("returns true when API responds ok", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 200 }));
      const result = await adapter.healthCheck({ apiKey: "test-key" });
      expect(result).toBe(true);
      expect(fetch).toHaveBeenCalledWith("https://api.apollo.io/v1/auth/health", {
        headers: { "X-Api-Key": "test-key" },
      });
    });

    it("returns false when API responds with error", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 401 }));
      const result = await adapter.healthCheck({ apiKey: "bad-key" });
      expect(result).toBe(false);
    });

    it("returns false when fetch throws", async () => {
      vi.mocked(fetch).mockRejectedValue(new Error("Network error"));
      const result = await adapter.healthCheck({ apiKey: "key" });
      expect(result).toBe(false);
    });
  });

  describe("callTool", () => {
    beforeEach(async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 200 }));
      await adapter.healthCheck({ apiKey: "test-key" });
    });

    it("routes searchPeople correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ people: [{ name: "John" }] })),
      );
      const result = await adapter.callTool("searchPeople", { query: "CEO" });
      expect(result).toEqual({ people: [{ name: "John" }] });
      expect(fetch).toHaveBeenLastCalledWith(
        "https://api.apollo.io/v1/mixed_people/search",
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("routes enrichCompany correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ organization: { name: "Acme" } })),
      );
      const result = await adapter.callTool("enrichCompany", { domain: "acme.com" });
      expect(result).toEqual({ organization: { name: "Acme" }, domain: "acme.com" });
    });

    it("routes createContact correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ contact: { id: "123" } })),
      );
      const result = await adapter.callTool("createContact", {
        data: { first_name: "Jane" },
      });
      expect(result).toEqual({ contact: { id: "123" } });
    });

    it("routes manageSequence correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ success: true })),
      );
      const result = await adapter.callTool("manageSequence", {
        action: "start",
        params: { sequenceId: "seq-1" },
      });
      expect(result).toEqual({ success: true });
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown",
      );
    });

    it("throws when API returns error status", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
      await expect(
        adapter.callTool("searchPeople", { query: "test" }),
      ).rejects.toThrow("Apollo API error: 500");
    });
  });

  describe("getAvailableTools", () => {
    it("returns four tool definitions", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(4);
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
      expect(names).toContain("searchPeople");
      expect(names).toContain("enrichCompany");
      expect(names).toContain("createContact");
      expect(names).toContain("manageSequence");
    });
  });
});
