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

function createMockCredentialStore(
  credentials: Record<string, string> = { apiKey: "test-key" },
): CredentialStore {
  return {
    retrieve: vi.fn().mockResolvedValue(credentials),
    store: vi.fn(),
    delete: vi.fn(),
    updateStatus: vi.fn(),
  } as unknown as CredentialStore;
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
        name: "slack__postMessage",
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
    it("retrieves credentials and passes them to adapter.callTool", async () => {
      const mockCallTool = vi.fn().mockResolvedValue({ ok: true });
      const registry = createMockRegistry({
        apollo: {
          getAvailableTools: () => [],
          callTool: mockCallTool,
        },
      });
      const creds = { apiKey: "apollo-key-123" };
      const credStore = createMockCredentialStore(creds);

      const provider = new ToolProvider(registry, credStore);
      const result = await provider.handleToolCall(
        "apollo.searchPeople",
        { query: "CEO" },
        "user_1",
      );

      expect(result).toEqual({ ok: true });
      expect(credStore.retrieve).toHaveBeenCalledWith("user_1", "apollo");
      expect(mockCallTool).toHaveBeenCalledWith(
        "searchPeople",
        { query: "CEO" },
        creds,
      );
    });

    it("throws when credentials not found", async () => {
      const registry = createMockRegistry({
        slack: {
          getAvailableTools: () => [],
          callTool: vi.fn(),
        },
      });
      const credStore = {
        retrieve: vi.fn().mockRejectedValue(
          new Error('No credentials found for user "user_1" integration "slack"'),
        ),
        store: vi.fn(),
        delete: vi.fn(),
        updateStatus: vi.fn(),
      } as unknown as CredentialStore;

      const provider = new ToolProvider(registry, credStore);

      await expect(
        provider.handleToolCall("slack.postMessage", { text: "hi" }, "user_1"),
      ).rejects.toThrow("No credentials found");
    });
  });
});
