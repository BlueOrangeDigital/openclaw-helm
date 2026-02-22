"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TONE_OPTIONS, FORMALITY_OPTIONS } from "@/lib/validation";

export function StyleForm() {
  const router = useRouter();
  const [tone, setTone] = useState("");
  const [formalityLevel, setFormalityLevel] = useState("");
  const [preferredSignOff, setPreferredSignOff] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const data: Record<string, string> = {};
    if (tone) data.tone = tone;
    if (formalityLevel) data.formalityLevel = formalityLevel;
    if (preferredSignOff) data.preferredSignOff = preferredSignOff;

    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error ?? "Failed to save");
      }
      router.push("/onboarding/writing");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <div>
        <label htmlFor="tone" className="block text-sm font-medium text-gray-700">Tone</label>
        <select id="tone" value={tone} onChange={(e) => setTone(e.target.value)} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2">
          <option value="">Select a tone</option>
          {TONE_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>{opt.charAt(0).toUpperCase() + opt.slice(1)}</option>
          ))}
        </select>
      </div>
      <fieldset>
        <legend className="block text-sm font-medium text-gray-700">Formality Level</legend>
        <div className="mt-2 space-y-2">
          {FORMALITY_OPTIONS.map((opt) => (
            <label key={opt} className="flex items-center gap-2">
              <input type="radio" name="formalityLevel" value={opt} checked={formalityLevel === opt} onChange={(e) => setFormalityLevel(e.target.value)} />
              <span className="text-sm">{opt.charAt(0).toUpperCase() + opt.slice(1)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="signOff" className="block text-sm font-medium text-gray-700">Preferred Sign-Off</label>
        <input id="signOff" type="text" value={preferredSignOff} onChange={(e) => setPreferredSignOff(e.target.value)} maxLength={200} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2" placeholder="e.g. Best, Josh" />
      </div>
      <div className="flex items-center justify-between pt-4">
        <button type="button" onClick={() => router.push("/onboarding/writing")} className="text-sm text-gray-500 hover:text-gray-700">Skip for now</button>
        <button type="submit" disabled={saving} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{saving ? "Saving..." : "Next"}</button>
      </div>
    </form>
  );
}
