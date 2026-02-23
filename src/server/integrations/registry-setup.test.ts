import { describe, it, expect, vi } from "vitest";
import { createDefaultRegistry } from "./registry-setup";

// Mock the Slack WebClient since it's an external dependency
vi.mock("@slack/web-api", () => ({
  WebClient: vi.fn(),
}));

describe("createDefaultRegistry", () => {
  it("creates a registry with all expected adapters", () => {
    const registry = createDefaultRegistry();
    const available = registry.listAvailable();

    expect(available).toContain("slack");
    expect(available).toContain("apollo");
    expect(available).toContain("hubspot");
    expect(available).toContain("google");
    expect(available).toContain("google-analytics");
    expect(available).toContain("asana");
    expect(available).toContain("claude-code");
    expect(available).toContain("web-research");
    expect(available).toContain("luma");
    expect(available).toContain("zest");
    expect(available).toContain("sanity");
    expect(available).toHaveLength(11);
  });

  it("each adapter can be retrieved by name", () => {
    const registry = createDefaultRegistry();

    expect(registry.getAdapter("slack").name).toBe("slack");
    expect(registry.getAdapter("apollo").name).toBe("apollo");
    expect(registry.getAdapter("hubspot").name).toBe("hubspot");
    expect(registry.getAdapter("google").name).toBe("google");
    expect(registry.getAdapter("google-analytics").name).toBe("google-analytics");
    expect(registry.getAdapter("asana").name).toBe("asana");
    expect(registry.getAdapter("claude-code").name).toBe("claude-code");
    expect(registry.getAdapter("web-research").name).toBe("web-research");
    expect(registry.getAdapter("luma").name).toBe("luma");
    expect(registry.getAdapter("zest").name).toBe("zest");
    expect(registry.getAdapter("sanity").name).toBe("sanity");
  });

  it("each adapter exposes tools", () => {
    const registry = createDefaultRegistry();
    const available = registry.listAvailable();

    for (const name of available) {
      const adapter = registry.getAdapter(name);
      const tools = adapter.getAvailableTools();
      expect(tools.length).toBeGreaterThan(0);
      for (const tool of tools) {
        expect(tool).toHaveProperty("name");
        expect(tool).toHaveProperty("description");
        expect(tool).toHaveProperty("inputSchema");
      }
    }
  });
});
