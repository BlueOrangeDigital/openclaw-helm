"use client";

import { useState } from "react";

interface PollingIntervalConfigProps {
  agentId: string;
  intervalMin: number;
}

export function PollingIntervalConfig({ agentId, intervalMin }: PollingIntervalConfigProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(intervalMin);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (value === intervalMin) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/agents/${agentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollingIntervalMin: value }),
      });
      if (res.ok) {
        setEditing(false);
      }
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <button
        onClick={() => setEditing(true)}
        className="mt-2 text-xs font-medium hover:underline"
        style={{ color: "var(--accent)" }}
      >
        Edit
      </button>
    );
  }

  return (
    <div className="mt-2 flex items-center gap-2">
      <input
        type="number"
        min={5}
        max={1440}
        value={value}
        onChange={(e) => setValue(Number(e.target.value))}
        className="w-20 rounded border px-2 py-1 text-sm"
        style={{ borderColor: "var(--border-default)" }}
      />
      <span className="text-xs" style={{ color: "var(--text-muted)" }}>min</span>
      <button
        onClick={save}
        disabled={saving || value < 5 || value > 1440}
        className="rounded px-2 py-1 text-xs font-medium text-white disabled:opacity-50"
        style={{ background: "var(--accent)" }}
      >
        {saving ? "..." : "Save"}
      </button>
      <button
        onClick={() => { setValue(intervalMin); setEditing(false); }}
        className="text-xs font-medium"
        style={{ color: "var(--text-muted)" }}
      >
        Cancel
      </button>
    </div>
  );
}
