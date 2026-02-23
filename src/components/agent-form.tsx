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

  const inputClass =
    "w-full rounded-md px-3 py-2 text-sm shadow-sm focus:outline-none";
  const inputStyle = {
    border: "1px solid var(--border-default)",
    color: "var(--text-primary)",
  };
  const focusStyle = "focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]";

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
          htmlFor="personaId"
          className="mb-1 block text-sm font-medium"
          style={{ color: "var(--text-primary)" }}
        >
          Persona
        </label>
        <select
          id="personaId"
          name="personaId"
          required
          className={`${inputClass} ${focusStyle}`}
          style={inputStyle}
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
          className="mb-1 block text-sm font-medium"
          style={{ color: "var(--text-primary)" }}
        >
          Workflow
        </label>
        <select
          id="workflowTemplateId"
          name="workflowTemplateId"
          required
          className={`${inputClass} ${focusStyle}`}
          style={inputStyle}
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
          className="mb-1 block text-sm font-medium"
          style={{ color: "var(--text-primary)" }}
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
          className={`${inputClass} ${focusStyle}`}
          style={inputStyle}
        />
      </div>

      <div>
        <label
          htmlFor="costBudget"
          className="mb-1 block text-sm font-medium"
          style={{ color: "var(--text-primary)" }}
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
          className={`${inputClass} ${focusStyle}`}
          style={inputStyle}
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        style={{ background: "var(--accent)" }}
      >
        {loading ? "Creating..." : "Create Agent"}
      </button>
    </form>
  );
}
