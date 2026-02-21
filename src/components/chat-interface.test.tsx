// @vitest-environment jsdom
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { ChatInterface } from "./chat-interface";

// Mock fetch
global.fetch = vi.fn();

describe("ChatInterface", () => {
  it("renders message input", () => {
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId={null}
        initialMessages={[]}
      />,
    );
    expect(screen.getByPlaceholderText(/message/i)).toBeInTheDocument();
  });

  it("renders initial messages", () => {
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId="conv-1"
        initialMessages={[
          { id: "1", role: "user", content: "Hello", toolCalls: [], tokensUsed: null, createdAt: new Date().toISOString() },
          { id: "2", role: "assistant", content: "Hi there!", toolCalls: [], tokensUsed: null, createdAt: new Date().toISOString() },
        ]}
      />,
    );
    expect(screen.getByText("Hello")).toBeInTheDocument();
    expect(screen.getByText("Hi there!")).toBeInTheDocument();
  });

  it("disables send button when input is empty", () => {
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId={null}
        initialMessages={[]}
      />,
    );
    expect(screen.getByRole("button", { name: /send/i })).toBeDisabled();
  });

  it("enables send button when input has text", () => {
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId={null}
        initialMessages={[]}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText(/message/i), {
      target: { value: "Hello" },
    });
    expect(screen.getByRole("button", { name: /send/i })).not.toBeDisabled();
  });

  it("shows empty state when no messages", () => {
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId={null}
        initialMessages={[]}
      />,
    );
    expect(screen.getByText(/start a conversation/i)).toBeInTheDocument();
  });

  it("renders tool calls within assistant messages", () => {
    render(
      <ChatInterface
        agentId="agent-1"
        conversationId="conv-1"
        initialMessages={[
          {
            id: "1",
            role: "assistant",
            content: "Let me check that.",
            toolCalls: [
              { name: "slack.postMessage", input: { channel: "C123" }, result: { ok: true } },
            ],
            tokensUsed: { input: 100, output: 50 },
            createdAt: new Date().toISOString(),
          },
        ]}
      />,
    );
    expect(screen.getByText("Let me check that.")).toBeInTheDocument();
    expect(screen.getByText("slack.postMessage")).toBeInTheDocument();
  });
});
