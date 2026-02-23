"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const DEPARTMENTS = [
  "Operations",
  "Sales",
  "Marketing",
  "Development",
  "Leadership",
  "HR",
] as const;

interface IdentityFormProps {
  userName: string;
}

export function IdentityForm({ userName }: IdentityFormProps) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [departments, setDepartments] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleDepartment(dept: string) {
    setDepartments((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [...prev, dept]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const data: Record<string, string> = {
      company: "Blue Orange Digital",
      companyDescription: "Data and analytics consulting firm",
      industry: "Technology",
    };
    if (title) data.title = title;
    if (departments.length > 0) data.department = departments.join(", ");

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

  const inputClass =
    "mt-1 block w-full rounded-md px-3 py-2 text-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]";
  const inputStyle = { border: "1px solid var(--border-default)", color: "var(--text-primary)" };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <p className="text-sm" style={{ color: "#DC2626" }} role="alert">
          {error}
        </p>
      )}
      <div>
        <label htmlFor="name" className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Name
        </label>
        <input
          id="name"
          type="text"
          value={userName}
          disabled
          className="mt-1 block w-full rounded-md px-3 py-2 text-sm"
          style={{ border: "1px solid var(--border-default)", background: "var(--bg-page)", color: "var(--text-muted)" }}
        />
      </div>
      <div>
        <label htmlFor="company" className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Company
        </label>
        <input
          id="company"
          type="text"
          value="Blue Orange Digital"
          disabled
          className="mt-1 block w-full rounded-md px-3 py-2 text-sm"
          style={{ border: "1px solid var(--border-default)", background: "var(--bg-page)", color: "var(--text-muted)" }}
        />
      </div>
      <div>
        <label htmlFor="title" className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Title / Role
        </label>
        <input
          id="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={100}
          className={inputClass}
          style={inputStyle}
          placeholder="e.g. CEO, VP Marketing, Solutions Architect"
        />
      </div>
      <fieldset>
        <legend className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Department
        </legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {DEPARTMENTS.map((dept) => (
            <label
              key={dept}
              className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors"
              style={
                departments.includes(dept)
                  ? { border: "1px solid var(--accent)", background: "rgba(255,107,44,0.06)", color: "var(--text-primary)" }
                  : { border: "1px solid var(--border-default)", color: "var(--text-primary)" }
              }
            >
              <input
                type="checkbox"
                checked={departments.includes(dept)}
                onChange={() => toggleDepartment(dept)}
                className="h-4 w-4 rounded"
                style={{ accentColor: "var(--accent)" }}
              />
              {dept}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex items-center justify-between pt-4">
        <button
          type="button"
          onClick={() => router.push("/onboarding/style")}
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
