"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";

interface AgentControlsProps {
  agentId: string;
  state: string;
}

export function AgentControls({ agentId, state }: AgentControlsProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function transition(newState: string) {
    setLoading(true);
    try {
      const res = await fetch(`/api/agents/${agentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: newState }),
      });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex gap-2">
      {state === "CREATED" && (
        <button
          onClick={() => transition("RUNNING")}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          style={{ background: "#16A34A" }}
        >
          <Play className="h-4 w-4" />
          Start
        </button>
      )}
      {state === "RUNNING" && (
        <button
          onClick={() => transition("PAUSED")}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          style={{ background: "#CA8A04" }}
        >
          <Pause className="h-4 w-4" />
          Pause
        </button>
      )}
      {state === "PAUSED" && (
        <button
          onClick={() => transition("RUNNING")}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          style={{ background: "var(--text-primary)" }}
        >
          <RotateCcw className="h-4 w-4" />
          Resume
        </button>
      )}
    </div>
  );
}
