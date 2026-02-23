"use client";

import { useState, useCallback } from "react";
import { ConversationSidebar } from "./conversation-sidebar";
import { ChatInterface } from "./chat-interface";

interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

interface ChatPageClientProps {
  agentId: string;
  personaName: string;
  conversations: Conversation[];
}

export function ChatPageClient({
  agentId,
  personaName,
  conversations: initialConversations,
}: ChatPageClientProps) {
  const [conversations, setConversations] = useState(initialConversations);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<never[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const handleSelectConversation = useCallback(
    async (id: string) => {
      setActiveConversationId(id);
      setLoadingMessages(true);
      try {
        const res = await fetch(`/api/agents/${agentId}/chat/${id}`);
        if (res.ok) {
          const data = await res.json();
          setMessages(data.messages);
        }
      } finally {
        setLoadingMessages(false);
      }
    },
    [agentId],
  );

  const handleNewConversation = useCallback(() => {
    setActiveConversationId(null);
    setMessages([]);
  }, []);

  const handleConversationCreated = useCallback(
    (id: string) => {
      setActiveConversationId(id);
      setConversations((prev) => [
        { id, title: "New conversation", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
        ...prev,
      ]);
    },
    [],
  );

  return (
    <div className="flex h-full w-full">
      <ConversationSidebar
        conversations={conversations}
        activeId={activeConversationId}
        onSelect={handleSelectConversation}
        onNew={handleNewConversation}
      />
      <div className="flex flex-1 flex-col">
        <div
          className="flex items-center gap-2 px-4 py-3"
          style={{ borderBottom: "1px solid var(--border-default)" }}
        >
          <h2
            className="text-sm font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            {personaName}
          </h2>
        </div>
        {loadingMessages ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Loading...
            </p>
          </div>
        ) : (
          <ChatInterface
            key={activeConversationId ?? "new"}
            agentId={agentId}
            conversationId={activeConversationId}
            initialMessages={messages}
            onConversationCreated={handleConversationCreated}
          />
        )}
      </div>
    </div>
  );
}
