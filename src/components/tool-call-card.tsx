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
    <div className="my-2 rounded-md border border-gray-200 bg-gray-50 text-sm">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-gray-400" />
        ) : (
          <ChevronRight className="h-4 w-4 text-gray-400" />
        )}
        <span className="font-mono text-xs font-medium text-gray-700">
          {name}
        </span>
        {loading ? (
          <span className="ml-auto text-xs text-gray-400">Running...</span>
        ) : isError ? (
          <XCircle className="ml-auto h-4 w-4 text-red-500" data-testid="tool-call-error" />
        ) : result !== undefined ? (
          <CheckCircle className="ml-auto h-4 w-4 text-green-500" />
        ) : null}
      </button>

      {expanded && (
        <div className="border-t border-gray-200 px-3 py-2 space-y-2">
          <div>
            <p className="text-xs font-medium text-gray-500">Input</p>
            <pre className="mt-1 overflow-x-auto rounded bg-white p-2 text-xs text-gray-700">
              {JSON.stringify(input, null, 2)}
            </pre>
          </div>
          {result !== undefined && (
            <div>
              <p className="text-xs font-medium text-gray-500">Result</p>
              <pre className="mt-1 overflow-x-auto rounded bg-white p-2 text-xs text-gray-700">
                {JSON.stringify(result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
