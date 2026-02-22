import { describe, it, expect, beforeEach } from "vitest";
import { WebResearchAdapter } from "./adapter";

describe("WebResearchAdapter", () => {
  let adapter: WebResearchAdapter;

  beforeEach(() => {
    adapter = new WebResearchAdapter();
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("web-research");
  });

  describe("healthCheck", () => {
    it("always returns true (built into Anthropic API)", async () => {
      const result = await adapter.healthCheck({});
      expect(result).toBe(true);
    });
  });

  describe("callTool", () => {
    it("returns informational note instead of making external call", async () => {
      const result = await adapter.callTool("search", { query: "test" });
      expect(result).toEqual({
        note: "web-research.search is handled by Anthropic's built-in web_search tool. No external call needed.",
      });
    });
  });

  describe("getAvailableTools", () => {
    it("returns one tool definition", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(1);
    });

    it("includes search tool", () => {
      const tools = adapter.getAvailableTools();
      expect(tools[0].name).toBe("search");
    });

    it("tool has required fields", () => {
      const tools = adapter.getAvailableTools();
      expect(tools[0]).toHaveProperty("name");
      expect(tools[0]).toHaveProperty("description");
      expect(tools[0]).toHaveProperty("inputSchema");
    });
  });
});
