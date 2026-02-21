import { describe, it, expect, vi, beforeEach } from "vitest";
import { MCPRegistry } from "./mcp-registry";
import { BaseAdapter, ToolDefinition } from "./base-adapter";

class MockAdapter extends BaseAdapter {
  readonly name = "mock-integration";

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    return credentials.apiKey === "valid";
  }

  async callTool(
    method: string,
    params: Record<string, unknown>,
    _credentials?: Record<string, string>,
  ): Promise<unknown> {
    if (method === "doSomething") {
      return { success: true, params };
    }
    throw new Error(`Unknown method: ${method}`);
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "doSomething",
        description: "Does something",
        inputSchema: { type: "object", properties: {} },
      },
    ];
  }
}

class AnotherMockAdapter extends BaseAdapter {
  readonly name = "another-integration";

  async healthCheck(): Promise<boolean> {
    return true;
  }

  async callTool(
    method: string,
    params: Record<string, unknown>,
    _credentials?: Record<string, string>,
  ): Promise<unknown> {
    return { method, params };
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "otherTool",
        description: "Another tool",
        inputSchema: { type: "object" },
      },
    ];
  }
}

describe("MCPRegistry", () => {
  let registry: MCPRegistry;
  let mockAdapter: MockAdapter;
  let anotherAdapter: AnotherMockAdapter;

  beforeEach(() => {
    registry = new MCPRegistry();
    mockAdapter = new MockAdapter();
    anotherAdapter = new AnotherMockAdapter();
  });

  describe("register", () => {
    it("registers an adapter by name", () => {
      registry.register("mock-integration", mockAdapter);
      expect(registry.listAvailable()).toContain("mock-integration");
    });

    it("overwrites an existing adapter with the same name", () => {
      const first = new MockAdapter();
      const second = new MockAdapter();
      registry.register("mock-integration", first);
      registry.register("mock-integration", second);
      expect(registry.getAdapter("mock-integration")).toBe(second);
    });
  });

  describe("getAdapter", () => {
    it("returns the registered adapter", () => {
      registry.register("mock-integration", mockAdapter);
      expect(registry.getAdapter("mock-integration")).toBe(mockAdapter);
    });

    it("throws if adapter not found", () => {
      expect(() => registry.getAdapter("nonexistent")).toThrow(
        'Adapter "nonexistent" not found'
      );
    });
  });

  describe("listAvailable", () => {
    it("returns empty array when no adapters registered", () => {
      expect(registry.listAvailable()).toEqual([]);
    });

    it("returns all registered adapter names", () => {
      registry.register("mock-integration", mockAdapter);
      registry.register("another-integration", anotherAdapter);
      const available = registry.listAvailable();
      expect(available).toContain("mock-integration");
      expect(available).toContain("another-integration");
      expect(available).toHaveLength(2);
    });
  });

  describe("callTool", () => {
    it("dispatches a tool call to the correct adapter", async () => {
      registry.register("mock-integration", mockAdapter);
      const result = await registry.callTool(
        "mock-integration",
        "doSomething",
        { foo: "bar" },
        { apiKey: "valid" }
      );
      expect(result).toEqual({ success: true, params: { foo: "bar" } });
    });

    it("throws if adapter not found", async () => {
      await expect(
        registry.callTool("nonexistent", "method", {}, {})
      ).rejects.toThrow('Adapter "nonexistent" not found');
    });

    it("propagates errors from the adapter", async () => {
      registry.register("mock-integration", mockAdapter);
      await expect(
        registry.callTool("mock-integration", "unknownMethod", {}, {})
      ).rejects.toThrow("Unknown method: unknownMethod");
    });
  });
});
