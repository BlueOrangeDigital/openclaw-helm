"use client";

import { Plus, MessageSquare } from "lucide-react";

interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

interface ConversationSidebarProps {
  conversations: Conversation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}

export function ConversationSidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
}: ConversationSidebarProps) {
  return (
    <div
      className="flex h-full w-64 flex-col"
      style={{ background: "var(--bg-card)", borderRight: "1px solid var(--border-default)" }}
    >
      <div className="p-3" style={{ borderBottom: "1px solid var(--border-default)" }}>
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium"
          style={{
            border: "1px solid var(--border-default)",
            color: "var(--text-primary)",
          }}
        >
          <Plus className="h-4 w-4" />
          New conversation
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {conversations.length === 0 ? (
          <p className="p-4 text-center text-xs" style={{ color: "var(--text-muted)" }}>
            No conversations yet
          </p>
        ) : (
          <ul className="space-y-1 p-2">
            {conversations.map((conv) => (
              <li key={conv.id}>
                <button
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm"
                  style={
                    activeId === conv.id
                      ? { background: "rgba(255,107,44,0.08)", color: "var(--accent)" }
                      : { color: "var(--text-primary)" }
                  }
                >
                  <MessageSquare className="h-4 w-4 shrink-0" />
                  <span className="truncate">{conv.title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
