import { describe, it, expect, beforeEach } from "vitest";
import { BaseAdapter, ToolDefinition } from "./base-adapter";

class TestAdapter extends BaseAdapter {
  readonly name = "test-adapter";

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    if (credentials.apiKey === "valid-key") return true;
    return false;
  }

  async callTool(
    method: string,
    params: Record<string, unknown>
  ): Promise<unknown> {
    if (method === "greet") {
      return { message: `Hello, ${params.name}` };
    }
    throw new Error(`Unknown method: ${method}`);
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "greet",
        description: "Greets a person by name",
        inputSchema: {
          type: "object",
          properties: {
            name: { type: "string", description: "Name to greet" },
          },
          required: ["name"],
        },
      },
    ];
  }
}

describe("BaseAdapter", () => {
  let adapter: TestAdapter;

  beforeEach(() => {
    adapter = new TestAdapter();
  });

  describe("healthCheck", () => {
    it("returns true for valid credentials", async () => {
      const result = await adapter.healthCheck({ apiKey: "valid-key" });
      expect(result).toBe(true);
    });

    it("returns false for invalid credentials", async () => {
      const result = await adapter.healthCheck({ apiKey: "bad-key" });
      expect(result).toBe(false);
    });
  });

  describe("callTool", () => {
    it("executes a known method and returns the result", async () => {
      const result = await adapter.callTool("greet", { name: "World" });
      expect(result).toEqual({ message: "Hello, World" });
    });

    it("throws for an unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown"
      );
    });
  });

  describe("getAvailableTools", () => {
    it("returns tool definitions with name, description, and inputSchema", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(1);
      expect(tools[0]).toEqual({
        name: "greet",
        description: "Greets a person by name",
        inputSchema: expect.objectContaining({
          type: "object",
          properties: expect.any(Object),
        }),
      });
    });

    it("returns tools conforming to ToolDefinition interface", () => {
      const tools = adapter.getAvailableTools();
      for (const tool of tools) {
        expect(tool).toHaveProperty("name");
        expect(tool).toHaveProperty("description");
        expect(tool).toHaveProperty("inputSchema");
        expect(typeof tool.name).toBe("string");
        expect(typeof tool.description).toBe("string");
        expect(typeof tool.inputSchema).toBe("object");
      }
    });
  });

  describe("adapter name", () => {
    it("exposes the adapter name", () => {
      expect(adapter.name).toBe("test-adapter");
    });
  });
});
