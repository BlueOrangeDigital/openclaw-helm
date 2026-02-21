import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ToolProvider } from "./tool-provider";

const mockCreate = vi.fn();

vi.mock("@anthropic-ai/sdk", () => {
  return {
    default: class MockAnthropic {
      messages = { create: mockCreate };
      constructor() {}
    },
  };
});

import { ClaudeRuntime } from "./claude-runtime";

function createMockToolProvider(
  overrides: Partial<ToolProvider> = {},
): ToolProvider {
  return {
    getToolsForStage: vi.fn().mockReturnValue([]),
    handleToolCall: vi.fn().mockResolvedValue({ ok: true }),
    ...overrides,
  } as unknown as ToolProvider;
}

describe("ClaudeRuntime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns text output and token counts for simple response", async () => {
    const provider = createMockToolProvider();
    const runtime = new ClaudeRuntime(provider, "test-key");

    mockCreate.mockResolvedValueOnce({
      content: [{ type: "text", text: "Hello world" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 10, output_tokens: 5 },
    });

    const result = await runtime.executeStage(
      "You are helpful",
      "Say hello",
      [],
    );

    expect(result.output).toBe("Hello world");
    expect(result.tokensUsed).toEqual({ input: 10, output: 5 });
    expect(result.toolCalls).toHaveLength(0);
  });

  it("handles tool use loop", async () => {
    const provider = createMockToolProvider({
      handleToolCall: vi.fn().mockResolvedValue({ data: "result" }),
    });
    const runtime = new ClaudeRuntime(provider, "test-key");

    // First response: tool_use
    mockCreate.mockResolvedValueOnce({
      content: [
        {
          type: "tool_use",
          id: "call_1",
          name: "slack.postMessage",
          input: { channel: "#general", text: "hi" },
        },
      ],
      stop_reason: "tool_use",
      usage: { input_tokens: 20, output_tokens: 15 },
    });

    // Second response: text (after tool result)
    mockCreate.mockResolvedValueOnce({
      content: [{ type: "text", text: "Message sent!" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 30, output_tokens: 10 },
    });

    const result = await runtime.executeStage(
      "You are helpful",
      "Post to slack",
      ["slack.postMessage"],
    );

    expect(result.output).toBe("Message sent!");
    expect(result.tokensUsed).toEqual({ input: 50, output: 25 });
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls[0]).toEqual({
      name: "slack.postMessage",
      input: { channel: "#general", text: "hi" },
    });
    expect(provider.handleToolCall).toHaveBeenCalledWith(
      "slack.postMessage",
      { channel: "#general", text: "hi" },
      "system",
    );
  });

  it("handles tool errors gracefully", async () => {
    const provider = createMockToolProvider({
      handleToolCall: vi.fn().mockRejectedValue(new Error("API failure")),
    });
    const runtime = new ClaudeRuntime(provider, "test-key");

    // First response: tool_use
    mockCreate.mockResolvedValueOnce({
      content: [
        {
          type: "tool_use",
          id: "call_err",
          name: "slack.postMessage",
          input: { channel: "#general" },
        },
      ],
      stop_reason: "tool_use",
      usage: { input_tokens: 10, output_tokens: 10 },
    });

    // Second response: text after error
    mockCreate.mockResolvedValueOnce({
      content: [{ type: "text", text: "Failed to post" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 15, output_tokens: 8 },
    });

    const result = await runtime.executeStage(
      "You are helpful",
      "Post to slack",
      ["slack.postMessage"],
    );

    expect(result.output).toBe("Failed to post");
    // Verify the error tool result was sent back
    expect(mockCreate).toHaveBeenCalledTimes(2);
    const secondCallMessages = mockCreate.mock.calls[1][0].messages;
    const toolResultMsg = secondCallMessages[secondCallMessages.length - 1];
    expect(toolResultMsg.content[0].is_error).toBe(true);
    expect(toolResultMsg.content[0].content).toBe("Error: API failure");
  });

  it("stops after maxIterations", async () => {
    const provider = createMockToolProvider();
    const runtime = new ClaudeRuntime(provider, "test-key");

    // Always return tool_use to exhaust iterations
    mockCreate.mockResolvedValue({
      content: [
        {
          type: "tool_use",
          id: "call_loop",
          name: "slack.postMessage",
          input: { channel: "#general" },
        },
      ],
      stop_reason: "tool_use",
      usage: { input_tokens: 5, output_tokens: 5 },
    });

    const result = await runtime.executeStage(
      "You are helpful",
      "Keep going",
      ["slack.postMessage"],
      3,
    );

    expect(result.output).toBe("Max iterations reached");
    expect(result.tokensUsed).toEqual({ input: 15, output: 15 });
    expect(mockCreate).toHaveBeenCalledTimes(3);
  });

  it("tracks all tool calls in result", async () => {
    const provider = createMockToolProvider({
      handleToolCall: vi.fn().mockResolvedValue({ ok: true }),
    });
    const runtime = new ClaudeRuntime(provider, "test-key");

    // First response: two tool calls
    mockCreate.mockResolvedValueOnce({
      content: [
        {
          type: "tool_use",
          id: "call_a",
          name: "slack.postMessage",
          input: { channel: "#a" },
        },
        {
          type: "tool_use",
          id: "call_b",
          name: "apollo.searchPeople",
          input: { query: "CEO" },
        },
      ],
      stop_reason: "tool_use",
      usage: { input_tokens: 10, output_tokens: 10 },
    });

    // Second response: text
    mockCreate.mockResolvedValueOnce({
      content: [{ type: "text", text: "Done" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 20, output_tokens: 5 },
    });

    const result = await runtime.executeStage(
      "You are helpful",
      "Do things",
      ["slack.postMessage", "apollo.searchPeople"],
    );

    expect(result.toolCalls).toHaveLength(2);
    expect(result.toolCalls[0]).toEqual({
      name: "slack.postMessage",
      input: { channel: "#a" },
    });
    expect(result.toolCalls[1]).toEqual({
      name: "apollo.searchPeople",
      input: { query: "CEO" },
    });
  });
});
