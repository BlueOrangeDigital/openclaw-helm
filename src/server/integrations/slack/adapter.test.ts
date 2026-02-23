import { describe, it, expect, beforeEach, vi } from "vitest";
import { SlackAdapter } from "./adapter";

const mockPostMessage = vi.fn();
const mockAuthTest = vi.fn();

vi.mock("@slack/web-api", () => {
  return {
    WebClient: vi.fn().mockImplementation(function () {
      return {
        auth: { test: mockAuthTest },
        chat: { postMessage: mockPostMessage },
      };
    }),
  };
});

describe("SlackAdapter", () => {
  let adapter: SlackAdapter;
  const creds = { botToken: "xoxb-valid" };

  beforeEach(() => {
    mockPostMessage.mockReset().mockResolvedValue({ ok: true, ts: "123.456" });
    mockAuthTest.mockReset().mockResolvedValue({ ok: true, user_id: "U123" });
    adapter = new SlackAdapter();
  });

  describe("name", () => {
    it("returns 'slack'", () => {
      expect(adapter.name).toBe("slack");
    });
  });

  describe("healthCheck", () => {
    it("returns true when auth.test succeeds", async () => {
      const result = await adapter.healthCheck({ botToken: "xoxb-valid" });
      expect(result).toBe(true);
    });

    it("returns false when auth.test returns not ok", async () => {
      mockAuthTest.mockResolvedValueOnce({ ok: false });
      const result = await adapter.healthCheck({ botToken: "xoxb-invalid" });
      expect(result).toBe(false);
    });

    it("returns false when auth.test throws", async () => {
      mockAuthTest.mockRejectedValueOnce(new Error("invalid_auth"));
      const result = await adapter.healthCheck({ botToken: "xoxb-bad" });
      expect(result).toBe(false);
    });
  });

  describe("getAvailableTools", () => {
    it("returns three tool definitions", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(3);
    });

    it("includes postMessage tool", () => {
      const tools = adapter.getAvailableTools();
      const postMessage = tools.find((t) => t.name === "postMessage");
      expect(postMessage).toBeDefined();
      expect(postMessage!.description).toContain("message");
    });

    it("includes postThread tool", () => {
      const tools = adapter.getAvailableTools();
      const postThread = tools.find((t) => t.name === "postThread");
      expect(postThread).toBeDefined();
      expect(postThread!.description).toContain("thread");
    });

    it("includes postInteractiveMessage tool", () => {
      const tools = adapter.getAvailableTools();
      const interactive = tools.find((t) => t.name === "postInteractiveMessage");
      expect(interactive).toBeDefined();
      expect(interactive!.description).toContain("interactive");
    });

    it("each tool has required fields", () => {
      const tools = adapter.getAvailableTools();
      for (const tool of tools) {
        expect(tool).toHaveProperty("name");
        expect(tool).toHaveProperty("description");
        expect(tool).toHaveProperty("inputSchema");
      }
    });
  });

  describe("callTool", () => {
    it("routes postMessage correctly", async () => {
      const result = await adapter.callTool("postMessage", {
        channel: "C123",
        text: "Hello",
      }, creds);
      expect(result).toHaveProperty("ok", true);
    });

    it("routes postThread correctly", async () => {
      const result = await adapter.callTool("postThread", {
        channel: "C123",
        threadTs: "123.456",
        text: "Reply",
      }, creds);
      expect(result).toHaveProperty("ok", true);
    });

    it("routes postInteractiveMessage correctly", async () => {
      const result = await adapter.callTool("postInteractiveMessage", {
        channel: "C123",
        text: "Choose",
        actions: [{ type: "button", text: { type: "plain_text", text: "Click" } }],
      }, creds);
      expect(result).toHaveProperty("ok", true);
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {}, creds)).rejects.toThrow("Unknown method: unknown");
    });

    it("throws when no credentials provided", async () => {
      await expect(adapter.callTool("postMessage", {
        channel: "C123",
        text: "Hello",
      })).rejects.toThrow("Slack client not initialized");
    });
  });

  describe("postMessage via callTool", () => {
    it("sends a message to the specified channel", async () => {
      const result = await adapter.callTool("postMessage", {
        channel: "C123",
        text: "Hello world",
      }, creds);
      expect(result).toHaveProperty("ok", true);
    });
  });

  describe("postThread via callTool", () => {
    it("sends a threaded reply", async () => {
      const result = await adapter.callTool("postThread", {
        channel: "C123",
        threadTs: "123.456",
        text: "Thread reply",
      }, creds);
      expect(result).toHaveProperty("ok", true);
    });
  });

  describe("postInteractiveMessage via callTool", () => {
    it("sends a message with action blocks", async () => {
      const actions = [
        { type: "button", text: { type: "plain_text", text: "Click me" } },
      ];
      const result = await adapter.callTool("postInteractiveMessage", {
        channel: "C123",
        text: "Choose:",
        actions,
      }, creds);
      expect(result).toHaveProperty("ok", true);
    });
  });
});
