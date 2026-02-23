"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface PersonaFormProps {
  initialData?: {
    id?: string;
    name: string;
    avatarUrl?: string | null;
    personalityConfig?: Record<string, unknown>;
  };
}

export function PersonaForm({ initialData }: PersonaFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEdit = !!initialData?.id;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const body = {
      name: form.get("name") as string,
      avatarUrl: (form.get("avatarUrl") as string) || undefined,
      personalityConfig: {},
    };

    try {
      const url = isEdit
        ? `/api/personas/${initialData.id}`
        : "/api/personas";
      const method = isEdit ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to save persona");
        return;
      }

      const persona = await res.json();

      // For new personas, auto-trigger Slack OAuth flow
      if (!isEdit && persona.id) {
        try {
          const slackRes = await fetch(`/api/personas/${persona.id}/slack-app`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
          });

          if (slackRes.ok) {
            const slackData = await slackRes.json();
            if (slackData.oauthUrl) {
              window.location.href = slackData.oauthUrl;
              return;
            }
          }
        } catch {
          // Slack setup failed — still navigate to persona page
        }
      }

      router.push("/dashboard/personas");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full rounded-md px-3 py-2 text-sm shadow-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]";
  const inputStyle = { border: "1px solid var(--border-default)", color: "var(--text-primary)" };

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-5">
      {error && (
        <div
          className="rounded-md p-3 text-sm"
          style={{ background: "rgba(220,38,38,0.08)", color: "#DC2626" }}
        >
          {error}
        </div>
      )}

      <div>
        <label
          htmlFor="name"
          className="mb-1 block text-sm font-medium"
          style={{ color: "var(--text-primary)" }}
        >
          Name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          defaultValue={initialData?.name ?? ""}
          className={inputClass}
          style={inputStyle}
        />
      </div>

      <div>
        <label
          htmlFor="avatarUrl"
          className="mb-1 block text-sm font-medium"
          style={{ color: "var(--text-primary)" }}
        >
          Avatar URL
        </label>
        <input
          id="avatarUrl"
          name="avatarUrl"
          type="url"
          defaultValue={initialData?.avatarUrl ?? ""}
          className={inputClass}
          style={inputStyle}
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        style={{ background: "var(--accent)" }}
      >
        {loading ? "Saving..." : isEdit ? "Update Persona" : "Create Persona"}
      </button>
    </form>
  );
}
