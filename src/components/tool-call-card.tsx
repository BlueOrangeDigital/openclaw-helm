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
      style={{ background: "#F7F5F0", border: "1px solid rgba(15,29,47,0.08)" }}
    >
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4" style={{ color: "#94A3B8" }} />
        ) : (
          <ChevronRight className="h-4 w-4" style={{ color: "#94A3B8" }} />
        )}
        <span className="font-mono text-xs font-medium" style={{ color: "#0F1D2F" }}>
          {name}
        </span>
        {loading ? (
          <span className="ml-auto text-xs" style={{ color: "#94A3B8" }}>Running...</span>
        ) : isError ? (
          <XCircle className="ml-auto h-4 w-4" style={{ color: "#DC2626" }} data-testid="tool-call-error" />
        ) : result !== undefined ? (
          <CheckCircle className="ml-auto h-4 w-4" style={{ color: "#16A34A" }} />
        ) : null}
      </button>

      {expanded && (
        <div className="px-3 py-2 space-y-2" style={{ borderTop: "1px solid rgba(15,29,47,0.06)" }}>
          <div>
            <p className="text-xs font-medium" style={{ color: "#94A3B8" }}>Input</p>
            <pre className="mt-1 overflow-x-auto rounded bg-white p-2 text-xs" style={{ color: "#0F1D2F" }}>
              {JSON.stringify(input, null, 2)}
            </pre>
          </div>
          {result !== undefined && (
            <div>
              <p className="text-xs font-medium" style={{ color: "#94A3B8" }}>Result</p>
              <pre className="mt-1 overflow-x-auto rounded bg-white p-2 text-xs" style={{ color: "#0F1D2F" }}>
                {JSON.stringify(result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
