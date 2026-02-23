"use client";

import { useState } from "react";
import { ChevronRight, ChevronDown, CheckCircle, XCircle } from "lucide-react";

interface ToolCallCardProps {
  name: string;
  input: Record<string, unknown>;
  result?: unknown;
  loading?: boolean;
}

export function ToolCallCard({ name, input, result, loading }: ToolCallCardProps) {
  const [expanded, setExpanded] = useState(false);
  const isError = result && typeof result === "object" && "error" in (result as Record<string, unknown>);

  return (
    <div
      className="my-2 rounded-md text-sm"
      style={{ background: "var(--bg-page)", border: "1px solid var(--border-default)" }}
    >
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
        ) : (
          <ChevronRight className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
        )}
        <span className="font-mono text-xs font-medium" style={{ color: "var(--text-primary)" }}>
          {name}
        </span>
        {loading ? (
          <span className="ml-auto text-xs" style={{ color: "var(--text-muted)" }}>Running...</span>
        ) : isError ? (
          <XCircle className="ml-auto h-4 w-4" style={{ color: "#DC2626" }} data-testid="tool-call-error" />
        ) : result !== undefined ? (
          <CheckCircle className="ml-auto h-4 w-4" style={{ color: "#16A34A" }} />
        ) : null}
      </button>

      {expanded && (
        <div className="px-3 py-2 space-y-2" style={{ borderTop: "1px solid var(--border-divider)" }}>
          <div>
            <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Input</p>
            <pre className="mt-1 overflow-x-auto rounded p-2 text-xs" style={{ color: "var(--text-primary)", background: "var(--bg-code)" }}>
              {JSON.stringify(input, null, 2)}
            </pre>
          </div>
          {result !== undefined && (
            <div>
              <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Result</p>
              <pre className="mt-1 overflow-x-auto rounded p-2 text-xs" style={{ color: "var(--text-primary)", background: "var(--bg-code)" }}>
                {JSON.stringify(result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
