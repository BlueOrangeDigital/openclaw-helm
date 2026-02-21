"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface AgentFormProps {
  personas: { id: string; name: string }[];
  workflows: { id: string; name: string; version: number }[];
}

export function AgentForm({ personas, workflows }: AgentFormProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const workflowId = form.get("workflowTemplateId") as string;
    const workflow = workflows.find((w) => w.id === workflowId);

    const body = {
      personaId: form.get("personaId") as string,
      workflowTemplateId: workflowId,
      workflowVersion: workflow?.version ?? 1,
      pollingIntervalMin: Number(form.get("pollingIntervalMin")) || 30,
      costBudget: Number(form.get("costBudget")) || 10,
    };

    try {
      const res = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to create agent");
        return;
      }

      router.push("/dashboard/agents");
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
          htmlFor="personaId"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Persona
        </label>
        <select
          id="personaId"
          name="personaId"
          required
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        >
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="workflowTemplateId"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Workflow
        </label>
        <select
          id="workflowTemplateId"
          name="workflowTemplateId"
          required
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        >
          {workflows.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} (v{w.version})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="pollingIntervalMin"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Polling Interval (minutes)
        </label>
        <input
          id="pollingIntervalMin"
          name="pollingIntervalMin"
          type="number"
          min={5}
          max={1440}
          defaultValue={30}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="costBudget"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Cost Budget ($)
        </label>
        <input
          id="costBudget"
          name="costBudget"
          type="number"
          min={0.01}
          step={0.01}
          defaultValue={10}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {loading ? "Creating..." : "Create Agent"}
      </button>
    </form>
  );
}
