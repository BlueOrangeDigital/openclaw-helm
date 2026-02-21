"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface PersonaFormProps {
  initialData?: {
    id?: string;
    name: string;
    avatarUrl?: string | null;
    slackChannelId?: string | null;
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
      slackChannelId: (form.get("slackChannelId") as string) || undefined,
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

      router.push("/dashboard/personas");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-5">
      {error && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div>
        <label
          htmlFor="name"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          defaultValue={initialData?.name ?? ""}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="avatarUrl"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Avatar URL
        </label>
        <input
          id="avatarUrl"
          name="avatarUrl"
          type="url"
          defaultValue={initialData?.avatarUrl ?? ""}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="slackChannelId"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Slack Channel ID
        </label>
        <input
          id="slackChannelId"
          name="slackChannelId"
          type="text"
          defaultValue={initialData?.slackChannelId ?? ""}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {loading ? "Saving..." : isEdit ? "Update Persona" : "Create Persona"}
      </button>
    </form>
  );
}
