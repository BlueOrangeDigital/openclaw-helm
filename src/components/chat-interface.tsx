"use client";

import { useState, useRef, useEffect } from "react";
import { Send } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ToolCallCard } from "./tool-call-card";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls: { name: string; input: Record<string, unknown>; result?: unknown }[];
  tokensUsed: { input: number; output: number } | null;
  createdAt: string;
}

interface StreamEvent {
  type: "text" | "tool_call" | "tool_result" | "done" | "error";
  content?: string;
  name?: string;
  input?: Record<string, unknown>;
  result?: unknown;
  conversationId?: string;
  tokensUsed?: { input: number; output: number };
  message?: string;
}

interface ChatInterfaceProps {
  agentId: string;
  conversationId: string | null;
  initialMessages: Message[];
  onConversationCreated?: (id: string) => void;
}

export function ChatInterface({
  agentId,
  conversationId: initialConversationId,
  initialMessages,
  onConversationCreated,
}: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [conversationId, setConversationId] = useState(initialConversationId);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current && typeof scrollRef.current.scrollTo === "function") {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight });
    }
  }, [messages]);

  async function handleSend() {
    if (!input.trim() || streaming) return;

    const userMessage: Message = {
      id: `temp-${Date.now()}`,
      role: "user",
      content: input.trim(),
      toolCalls: [],
      tokensUsed: null,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setStreaming(true);

    const assistantId = `temp-assistant-${Date.now()}`;
    const assistantMessage: Message = {
      id: assistantId,
      role: "assistant",
      content: "",
      toolCalls: [],
      tokensUsed: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, assistantMessage]);

    try {
      const res = await fetch(`/api/agents/${agentId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(conversationId ? { conversationId } : {}),
          message: userMessage.content,
        }),
      });

      if (!res.ok || !res.body) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: "Failed to get response." }
              : m,
          ),
        );
        setStreaming(false);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const event: StreamEvent = JSON.parse(line);

          if (event.type === "text") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + (event.content ?? "") }
                  : m,
              ),
            );
          } else if (event.type === "tool_call") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      toolCalls: [
                        ...m.toolCalls,
                        {
                          name: event.name!,
                          input: event.input ?? {},
                        },
                      ],
                    }
                  : m,
              ),
            );
          } else if (event.type === "tool_result") {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const updatedCalls = [...m.toolCalls];
                const lastCall = updatedCalls.findLast(
                  (tc) => tc.name === event.name && !tc.result,
                );
                if (lastCall) lastCall.result = event.result;
                return { ...m, toolCalls: updatedCalls };
              }),
            );
          } else if (event.type === "done") {
            if (event.conversationId && !conversationId) {
              setConversationId(event.conversationId);
              onConversationCreated?.(event.conversationId);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, tokensUsed: event.tokensUsed ?? null }
                  : m,
              ),
            );
          } else if (event.type === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + `\n\nError: ${event.message}` }
                  : m,
              ),
            );
          }
        }
      }
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: m.content || "Connection error." }
            : m,
        ),
      );
    } finally {
      setStreaming(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="flex h-full flex-col" style={{ background: "var(--bg-page)" }}>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <p className="text-center text-sm pt-8" style={{ color: "var(--text-muted)" }}>
            Start a conversation with your agent.
          </p>
        )}
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className="max-w-[75%] rounded-lg px-4 py-2"
              style={
                msg.role === "user"
                  ? { background: "var(--bg-chat-user)", color: "var(--text-chat-user)" }
                  : { background: "var(--bg-chat-assistant)", color: "var(--text-primary)", border: "1px solid var(--border-default)" }
              }
            >
              {msg.role === "user" ? (
                <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
              ) : (
                <div className="prose prose-sm max-w-none prose-p:my-1 prose-headings:my-2 prose-ul:my-1 prose-ol:my-1 prose-li:my-0 prose-pre:my-2 prose-code:rounded prose-code:bg-gray-100 prose-code:px-1 prose-code:py-0.5 prose-code:text-gray-800 prose-code:before:content-none prose-code:after:content-none prose-pre:bg-gray-900 prose-pre:text-gray-100">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {msg.content}
                  </ReactMarkdown>
                </div>
              )}
              {msg.toolCalls.map((tc, i) => (
                <ToolCallCard
                  key={`${msg.id}-tool-${i}`}
                  name={tc.name}
                  input={tc.input}
                  result={tc.result}
                  loading={!tc.result}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="p-4" style={{ borderTop: "1px solid var(--border-default)", background: "var(--bg-chat-input)" }}>
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message..."
            disabled={streaming}
            className="flex-1 rounded-md px-3 py-2 text-sm shadow-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C] disabled:opacity-50"
            style={{ border: "1px solid var(--border-default)", color: "var(--text-primary)", background: "var(--bg-input)" }}
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={!input.trim() || streaming}
            aria-label="Send"
            className="inline-flex items-center rounded-md px-3 py-2 text-white disabled:opacity-50"
            style={{ background: "var(--accent)" }}
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
