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
    expect(available).toContain("google-workspace");
    expect(available).toContain("asana");
    expect(available).toContain("claude-code");
    expect(available).toContain("web-research");
    expect(available).toHaveLength(7);
  });

  it("each adapter can be retrieved by name", () => {
    const registry = createDefaultRegistry();

    expect(registry.getAdapter("slack").name).toBe("slack");
    expect(registry.getAdapter("apollo").name).toBe("apollo");
    expect(registry.getAdapter("hubspot").name).toBe("hubspot");
    expect(registry.getAdapter("google-workspace").name).toBe("google-workspace");
    expect(registry.getAdapter("asana").name).toBe("asana");
    expect(registry.getAdapter("claude-code").name).toBe("claude-code");
    expect(registry.getAdapter("web-research").name).toBe("web-research");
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
