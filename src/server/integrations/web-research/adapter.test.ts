import { describe, it, expect, vi, beforeEach } from "vitest";
import { WebResearchAdapter } from "./adapter";

describe("WebResearchAdapter", () => {
  let adapter: WebResearchAdapter;

  beforeEach(() => {
    adapter = new WebResearchAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("web-research");
  });

  describe("healthCheck", () => {
    it("returns true (built-in capability)", async () => {
      const result = await adapter.healthCheck({});
      expect(result).toBe(true);
    });

    it("stores credentials when provided", async () => {
      const result = await adapter.healthCheck({ apiKey: "optional-key" });
      expect(result).toBe(true);
    });
  });

  describe("callTool", () => {
    beforeEach(async () => {
      await adapter.healthCheck({});
    });

    it("routes search correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(
          JSON.stringify({
            results: [{ title: "Test Result", url: "https://example.com" }],
          }),
        ),
      );
      const result = await adapter.callTool("search", { query: "AI agents" });
      expect(result).toEqual({
        results: [{ title: "Test Result", url: "https://example.com" }],
      });
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining("/v1/search?q=AI%20agents"),
        expect.any(Object),
      );
    });

    it("routes extractContent correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(
          JSON.stringify({ content: "Page content here", title: "Example Page" }),
        ),
      );
      const result = await adapter.callTool("extractContent", {
        url: "https://example.com/page",
      });
      expect(result).toEqual({
        content: "Page content here",
        title: "Example Page",
      });
    });

    it("includes auth header when apiKey provided", async () => {
      await adapter.healthCheck({ apiKey: "my-key" });
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ results: [] })),
      );
      await adapter.callTool("search", { query: "test" });
      expect(fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer my-key",
          }),
        }),
      );
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown",
      );
    });

    it("throws when API returns error status", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
      await expect(
        adapter.callTool("search", { query: "test" }),
      ).rejects.toThrow("Search API error: 500");
    });

    it("throws when extract API returns error status", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 404 }));
      await expect(
        adapter.callTool("extractContent", { url: "https://bad.com" }),
      ).rejects.toThrow("Extract API error: 404");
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
      expect(names).toContain("search");
      expect(names).toContain("extractContent");
    });
  });
});
