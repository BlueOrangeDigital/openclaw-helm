import { describe, it, expect, vi } from "vitest";
import { ToolProvider } from "./tool-provider";
import type { MCPRegistry } from "../integrations/mcp-registry";
import type { CredentialStore } from "../integrations/credential-store";
import type { ToolDefinition } from "../integrations/base-adapter";

function createMockRegistry(
  adapters: Record<
    string,
    { getAvailableTools: () => ToolDefinition[]; callTool: ReturnType<typeof vi.fn> }
  > = {},
): MCPRegistry {
  return {
    getAdapter: vi.fn((name: string) => {
      const adapter = adapters[name];
      if (!adapter) throw new Error(`Adapter "${name}" not found`);
      return adapter;
    }),
    callTool: vi.fn(),
    register: vi.fn(),
    listAvailable: vi.fn(),
  } as unknown as MCPRegistry;
}

function createMockCredentialStore(): CredentialStore {
  return {} as CredentialStore;
}

describe("ToolProvider", () => {
  describe("getToolsForStage", () => {
    it("maps adapter tools to Claude format", () => {
      const registry = createMockRegistry({
        slack: {
          getAvailableTools: () => [
            {
              name: "postMessage",
              description: "Post a message to Slack",
              inputSchema: {
                type: "object",
                properties: {
                  channel: { type: "string" },
                  text: { type: "string" },
                },
                required: ["channel", "text"],
              },
            },
          ],
          callTool: vi.fn(),
        },
      });

      const provider = new ToolProvider(registry, createMockCredentialStore());
      const tools = provider.getToolsForStage(["slack.postMessage"]);

      expect(tools).toHaveLength(1);
      expect(tools[0]).toEqual({
        name: "slack.postMessage",
        description: "Post a message to Slack",
        input_schema: {
          type: "object",
          properties: {
            channel: { type: "string" },
            text: { type: "string" },
          },
          required: ["channel", "text"],
        },
      });
    });

    it("skips missing adapters gracefully", () => {
      const registry = createMockRegistry({});
      const provider = new ToolProvider(registry, createMockCredentialStore());
      const tools = provider.getToolsForStage(["nonexistent.doSomething"]);

      expect(tools).toHaveLength(0);
    });

    it("skips missing tool methods gracefully", () => {
      const registry = createMockRegistry({
        slack: {
          getAvailableTools: () => [
            {
              name: "postMessage",
              description: "Post a message to Slack",
              inputSchema: { type: "object", properties: {} },
            },
          ],
          callTool: vi.fn(),
        },
      });

      const provider = new ToolProvider(registry, createMockCredentialStore());
      const tools = provider.getToolsForStage(["slack.nonExistentMethod"]);

      expect(tools).toHaveLength(0);
    });
  });

  describe("handleToolCall", () => {
    it("routes to correct adapter.method via registry", async () => {
      const mockCallTool = vi.fn().mockResolvedValue({ ok: true });
      const registry = createMockRegistry({
        apollo: {
          getAvailableTools: () => [],
          callTool: mockCallTool,
        },
      });

      const provider = new ToolProvider(registry, createMockCredentialStore());
      const result = await provider.handleToolCall("apollo.searchPeople", {
        query: "CEO",
      });

      expect(result).toEqual({ ok: true });
      expect(mockCallTool).toHaveBeenCalledWith("searchPeople", { query: "CEO" });
    });
  });
});
