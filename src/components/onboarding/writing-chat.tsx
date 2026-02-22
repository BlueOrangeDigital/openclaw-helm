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

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {!summary ? (
        <>
          <p className="text-sm text-gray-600">Paste 1-5 writing samples below, separated by a line containing only <code>---</code>.</p>
          <textarea value={samples} onChange={(e) => setSamples(e.target.value)} rows={8} className="block w-full rounded-md border border-gray-300 px-3 py-2" placeholder="Paste your emails or messages here..." aria-label="Writing samples" />
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => router.push("/onboarding/complete")} className="text-sm text-gray-500 hover:text-gray-700">Skip for now</button>
            <button type="button" onClick={handleAnalyze} disabled={loading} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{loading ? "Analyzing..." : "Analyze My Style"}</button>
          </div>
        </>
      ) : (
        <>
          <div className="rounded-md bg-gray-50 p-4">
            <h3 className="text-sm font-medium text-gray-700">Your Writing Style</h3>
            <p className="mt-1 text-sm text-gray-600">{summary}</p>
          </div>
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setSummary(null)} className="text-sm text-gray-500 hover:text-gray-700">Try Again</button>
            <button type="button" onClick={() => router.push("/onboarding/complete")} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Looks Good!</button>
          </div>
        </>
      )}
    </div>
  );
}
