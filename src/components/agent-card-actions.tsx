"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";

interface AgentCardActionsProps {
  agentId: string;
  state: string;
}

export function AgentCardActions({ agentId, state }: AgentCardActionsProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const canPause = state === "RUNNING";
  const canResume = state === "PAUSED" || state === "CREATED";
  const showToggle = canPause || canResume;

  async function toggleState(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setLoading(true);
    try {
      const newState = canPause ? "PAUSED" : "RUNNING";
      await fetch(`/api/agents/${agentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: newState }),
      });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-4 flex items-center gap-2">
      <Link
        href={`/dashboard/agents/${agentId}/chat`}
        className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-white transition-colors hover:brightness-110"
        style={{ background: "#FF6B2C" }}
        onClick={(e) => e.stopPropagation()}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
        Open Chat
      </Link>
      {showToggle && (
        <button
          onClick={toggleState}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-gray-50 disabled:opacity-50"
          style={{
            borderColor: "rgba(15,29,47,0.12)",
            color: canPause ? "#CA8A04" : "#16A34A",
          }}
        >
          {canPause ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="5,3 19,12 5,21" />
            </svg>
          )}
          {loading ? "..." : canPause ? "Pause" : "Resume"}
        </button>
      )}
    </div>
  );
}
