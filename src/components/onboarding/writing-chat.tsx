"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function WritingChat() {
  const router = useRouter();
  const [samples, setSamples] = useState("");
  const [summary, setSummary] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAnalyze() {
    setLoading(true);
    setError(null);

    const sampleList = samples.split("\n---\n").filter((s) => s.trim().length > 0);
    if (sampleList.length === 0) {
      setError("Please paste at least one writing sample.");
      setLoading(false);
      return;
    }

    try {
      const res = await fetch("/api/profile/writing-style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ samples: sampleList.slice(0, 5) }),
      });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error ?? "Failed to analyze");
      }
      const body = await res.json();
      setSummary(body.writingStyleSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze");
    } finally {
      setLoading(false);
    }
  }

  const inputStyle = { border: "1px solid var(--border-default)", color: "var(--text-primary)" };

  return (
    <div className="space-y-4">
      {error && (
        <p className="text-sm" style={{ color: "#DC2626" }} role="alert">
          {error}
        </p>
      )}
      {!summary ? (
        <>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Paste 1-5 writing samples below, separated by a line containing only <code style={{ background: "rgba(15,29,47,0.06)", padding: "1px 4px", borderRadius: "3px" }}>---</code>.
          </p>
          <textarea
            value={samples}
            onChange={(e) => setSamples(e.target.value)}
            rows={8}
            className="block w-full rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]"
            style={inputStyle}
            placeholder="Paste your emails or messages here..."
            aria-label="Writing samples"
          />
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => router.push("/onboarding/complete")}
              className="text-sm"
              style={{ color: "var(--text-muted)" }}
            >
              Skip for now
            </button>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loading}
              className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              style={{ background: "var(--accent)" }}
            >
              {loading ? "Analyzing..." : "Analyze My Style"}
            </button>
          </div>
        </>
      ) : (
        <>
          <div
            className="rounded-md p-4"
            style={{ background: "var(--bg-page)", border: "1px solid var(--border-default)" }}
          >
            <h3 className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
              Your Writing Style
            </h3>
            <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
              {summary}
            </p>
          </div>
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSummary(null)}
              className="text-sm"
              style={{ color: "var(--text-muted)" }}
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => router.push("/onboarding/complete")}
              className="rounded-md px-4 py-2 text-sm font-medium text-white"
              style={{ background: "var(--accent)" }}
            >
              Looks Good!
            </button>
          </div>
        </>
      )}
    </div>
  );
}
