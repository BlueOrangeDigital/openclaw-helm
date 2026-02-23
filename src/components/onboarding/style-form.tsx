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

  const selectClass =
    "mt-1 block w-full rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]";
  const selectStyle = { border: "1px solid var(--border-default)", color: "var(--text-primary)" };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <p className="text-sm" style={{ color: "#DC2626" }} role="alert">
          {error}
        </p>
      )}
      <div>
        <label htmlFor="tone" className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Tone
        </label>
        <select
          id="tone"
          value={tone}
          onChange={(e) => setTone(e.target.value)}
          className={selectClass}
          style={selectStyle}
        >
          <option value="">Select a tone</option>
          {TONE_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt.charAt(0).toUpperCase() + opt.slice(1)}
            </option>
          ))}
        </select>
      </div>
      <fieldset>
        <legend className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Formality Level
        </legend>
        <div className="mt-2 space-y-2">
          {FORMALITY_OPTIONS.map((opt) => (
            <label key={opt} className="flex items-center gap-2">
              <input
                type="radio"
                name="formalityLevel"
                value={opt}
                checked={formalityLevel === opt}
                onChange={(e) => setFormalityLevel(e.target.value)}
                style={{ accentColor: "var(--accent)" }}
              />
              <span className="text-sm" style={{ color: "var(--text-primary)" }}>
                {opt.charAt(0).toUpperCase() + opt.slice(1)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="signOff" className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Preferred Sign-Off
        </label>
        <input
          id="signOff"
          type="text"
          value={preferredSignOff}
          onChange={(e) => setPreferredSignOff(e.target.value)}
          maxLength={200}
          className={selectClass}
          style={selectStyle}
          placeholder="e.g. Best, Josh"
        />
      </div>
      <div className="flex items-center justify-between pt-4">
        <button
          type="button"
          onClick={() => router.push("/onboarding/writing")}
          className="text-sm"
          style={{ color: "var(--text-muted)" }}
        >
          Skip for now
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          style={{ background: "var(--accent)" }}
        >
          {saving ? "Saving..." : "Next"}
        </button>
      </div>
    </form>
  );
}
