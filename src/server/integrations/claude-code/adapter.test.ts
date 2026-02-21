import { describe, it, expect, vi, beforeEach } from "vitest";
import { ClaudeCodeAdapter } from "./adapter";

describe("ClaudeCodeAdapter", () => {
  let adapter: ClaudeCodeAdapter;

  beforeEach(() => {
    adapter = new ClaudeCodeAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("claude-code");
  });

  describe("healthCheck", () => {
    it("returns true when service responds ok", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ ok: true })));
      const result = await adapter.healthCheck({ serviceApiKey: "test-key" });
      expect(result).toBe(true);
    });

    it("returns false when service responds with error", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
      const result = await adapter.healthCheck({ serviceApiKey: "bad-key" });
      expect(result).toBe(false);
    });

    it("returns false when fetch throws", async () => {
      vi.mocked(fetch).mockRejectedValue(new Error("Network error"));
      const result = await adapter.healthCheck({ serviceApiKey: "key" });
      expect(result).toBe(false);
    });
  });

  describe("callTool", () => {
    beforeEach(async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ ok: true })));
      await adapter.healthCheck({ serviceApiKey: "test-key" });
    });

    it("routes generateAsset correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(
          JSON.stringify({ asset: { type: "email", content: "Hello..." } }),
        ),
      );
      const result = await adapter.callTool("generateAsset", {
        type: "email",
        params: { subject: "Welcome" },
      });
      expect(result).toEqual({ asset: { type: "email", content: "Hello..." } });
      expect(fetch).toHaveBeenLastCalledWith(
        expect.stringContaining("/generate-asset"),
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("routes deployLandingPage correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ url: "https://pages.bodi.dev/abc" })),
      );
      const result = await adapter.callTool("deployLandingPage", {
        content: "<h1>Hello</h1>",
        styling: { theme: "dark" },
      });
      expect(result).toEqual({ url: "https://pages.bodi.dev/abc" });
    });

    it("routes generateOnePager correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ document: { title: "One Pager" } })),
      );
      const result = await adapter.callTool("generateOnePager", {
        prompt: "Create a one-pager for our SaaS product",
      });
      expect(result).toEqual({ document: { title: "One Pager" } });
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown",
      );
    });

    it("throws when API returns error status", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
      await expect(
        adapter.callTool("generateOnePager", { prompt: "test" }),
      ).rejects.toThrow("Claude Code API error: 500");
    });
  });

  describe("getAvailableTools", () => {
    it("returns three tool definitions", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(3);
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
      expect(names).toContain("generateAsset");
      expect(names).toContain("deployLandingPage");
      expect(names).toContain("generateOnePager");
    });
  });
});
