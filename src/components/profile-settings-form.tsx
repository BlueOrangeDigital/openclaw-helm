"use client";

import { useState, useEffect } from "react";
import { INDUSTRY_OPTIONS, TONE_OPTIONS, FORMALITY_OPTIONS } from "@/lib/validation";

interface ProfileData {
  title?: string | null;
  company?: string | null;
  companyDescription?: string | null;
  industry?: string | null;
  tone?: string | null;
  formalityLevel?: string | null;
  preferredSignOff?: string | null;
  writingStyleSummary?: string | null;
}

export function ProfileSettingsForm() {
  const [profile, setProfile] = useState<ProfileData>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showWritingCapture, setShowWritingCapture] = useState(false);
  const [samples, setSamples] = useState("");
  const [analyzingStyle, setAnalyzingStyle] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/profile");
        const data = await res.json();
        if (data.profile) setProfile(data.profile);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    const data: Record<string, string> = {};
    if (profile.title) data.title = profile.title;
    if (profile.company) data.company = profile.company;
    if (profile.companyDescription) data.companyDescription = profile.companyDescription;
    if (profile.industry) data.industry = profile.industry;
    if (profile.tone) data.tone = profile.tone;
    if (profile.formalityLevel) data.formalityLevel = profile.formalityLevel;
    if (profile.preferredSignOff) data.preferredSignOff = profile.preferredSignOff;

    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to save");
      setMessage("Profile saved successfully");
    } catch {
      setMessage("Failed to save profile");
    } finally {
      setSaving(false);
    }
  }

  async function handleRecaptureStyle() {
    setAnalyzingStyle(true);
    setMessage(null);

    const sampleList = samples.split("\n---\n").filter((s) => s.trim().length > 0);
    if (sampleList.length === 0) {
      setMessage("Please paste at least one writing sample");
      setAnalyzingStyle(false);
      return;
    }

    try {
      const res = await fetch("/api/profile/writing-style", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ samples: sampleList.slice(0, 5) }),
      });
      if (!res.ok) throw new Error("Failed to analyze");
      const data = await res.json();
      setProfile((prev) => ({ ...prev, writingStyleSummary: data.writingStyleSummary }));
      setShowWritingCapture(false);
      setSamples("");
      setMessage("Writing style updated");
    } catch {
      setMessage("Failed to analyze writing style");
    } finally {
      setAnalyzingStyle(false);
    }
  }

  if (loading) return <p>Loading...</p>;

  return (
    <div className="space-y-6">
      {message && <p className="text-sm text-blue-600" role="status">{message}</p>}
      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label htmlFor="title" className="block text-sm font-medium text-gray-700">Title</label>
          <input id="title" type="text" value={profile.title ?? ""} onChange={(e) => setProfile({ ...profile, title: e.target.value })} maxLength={100} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2" />
          {!profile.title && <p className="mt-1 text-xs text-gray-400">Fill this in to improve your experience</p>}
        </div>
        <div>
          <label htmlFor="company" className="block text-sm font-medium text-gray-700">Company</label>
          <input id="company" type="text" value={profile.company ?? ""} onChange={(e) => setProfile({ ...profile, company: e.target.value })} maxLength={200} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2" />
          {!profile.company && <p className="mt-1 text-xs text-gray-400">Fill this in to improve your experience</p>}
        </div>
        <div>
          <label htmlFor="companyDescription" className="block text-sm font-medium text-gray-700">Company Description</label>
          <textarea id="companyDescription" value={profile.companyDescription ?? ""} onChange={(e) => setProfile({ ...profile, companyDescription: e.target.value })} maxLength={2000} rows={3} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <div>
          <label htmlFor="industry" className="block text-sm font-medium text-gray-700">Industry</label>
          <select id="industry" value={profile.industry ?? ""} onChange={(e) => setProfile({ ...profile, industry: e.target.value })} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2">
            <option value="">Select an industry</option>
            {INDUSTRY_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="tone" className="block text-sm font-medium text-gray-700">Tone</label>
          <select id="tone" value={profile.tone ?? ""} onChange={(e) => setProfile({ ...profile, tone: e.target.value })} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2">
            <option value="">Select a tone</option>
            {TONE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt.charAt(0).toUpperCase() + opt.slice(1)}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="formalityLevel" className="block text-sm font-medium text-gray-700">Formality Level</label>
          <select id="formalityLevel" value={profile.formalityLevel ?? ""} onChange={(e) => setProfile({ ...profile, formalityLevel: e.target.value })} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2">
            <option value="">Select formality</option>
            {FORMALITY_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>{opt.charAt(0).toUpperCase() + opt.slice(1)}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="signOff" className="block text-sm font-medium text-gray-700">Preferred Sign-Off</label>
          <input id="signOff" type="text" value={profile.preferredSignOff ?? ""} onChange={(e) => setProfile({ ...profile, preferredSignOff: e.target.value })} maxLength={200} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2" />
        </div>
        <button type="submit" disabled={saving} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{saving ? "Saving..." : "Save Profile"}</button>
      </form>

      <div className="border-t pt-6">
        <h3 className="text-sm font-medium text-gray-900">Writing Style</h3>
        {profile.writingStyleSummary ? (
          <p className="mt-1 text-sm text-gray-600">{profile.writingStyleSummary}</p>
        ) : (
          <p className="mt-1 text-sm text-gray-400">No writing style captured yet</p>
        )}
        {!showWritingCapture ? (
          <button type="button" onClick={() => setShowWritingCapture(true)} className="mt-2 text-sm text-blue-600 hover:text-blue-800">Re-capture writing style</button>
        ) : (
          <div className="mt-3 space-y-2">
            <textarea value={samples} onChange={(e) => setSamples(e.target.value)} rows={5} className="block w-full rounded-md border border-gray-300 px-3 py-2" placeholder="Paste writing samples separated by ---" aria-label="Writing samples" />
            <div className="flex gap-2">
              <button type="button" onClick={handleRecaptureStyle} disabled={analyzingStyle} className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{analyzingStyle ? "Analyzing..." : "Analyze"}</button>
              <button type="button" onClick={() => setShowWritingCapture(false)} className="text-sm text-gray-500 hover:text-gray-700">Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
