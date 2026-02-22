"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { INDUSTRY_OPTIONS } from "@/lib/validation";

export function IdentityForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [companyDescription, setCompanyDescription] = useState("");
  const [industry, setIndustry] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const data: Record<string, string> = {};
    if (title) data.title = title;
    if (company) data.company = company;
    if (companyDescription) data.companyDescription = companyDescription;
    if (industry) data.industry = industry;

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
      router.push("/onboarding/style");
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
        <label htmlFor="title" className="block text-sm font-medium text-gray-700">Title</label>
        <input id="title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2" placeholder="e.g. CEO, VP Marketing" />
      </div>
      <div>
        <label htmlFor="company" className="block text-sm font-medium text-gray-700">Company</label>
        <input id="company" type="text" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={200} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2" placeholder="e.g. Blue Orange Digital" />
      </div>
      <div>
        <label htmlFor="companyDescription" className="block text-sm font-medium text-gray-700">Company Description</label>
        <textarea id="companyDescription" value={companyDescription} onChange={(e) => setCompanyDescription(e.target.value)} maxLength={2000} rows={3} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2" placeholder="Brief description of what your company does" />
      </div>
      <div>
        <label htmlFor="industry" className="block text-sm font-medium text-gray-700">Industry</label>
        <select id="industry" value={industry} onChange={(e) => setIndustry(e.target.value)} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2">
          <option value="">Select an industry</option>
          {INDUSTRY_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      </div>
      <div className="flex items-center justify-between pt-4">
        <button type="button" onClick={() => router.push("/onboarding/style")} className="text-sm text-gray-500 hover:text-gray-700">Skip for now</button>
        <button type="submit" disabled={saving} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{saving ? "Saving..." : "Next"}</button>
      </div>
    </form>
  );
}
