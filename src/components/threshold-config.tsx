"use client";

import { useState } from "react";

interface ThresholdConfigProps {
  agentId: string;
  budget: number;
  warningThreshold: number;
  pauseThreshold: number;
}

export function ThresholdConfig({
  agentId,
  budget,
  warningThreshold,
  pauseThreshold,
}: ThresholdConfigProps) {
  const [warning, setWarning] = useState(warningThreshold);
  const [pause, setPause] = useState(pauseThreshold);
  const [budgetVal, setBudgetVal] = useState(budget);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await fetch(`/api/agents/${agentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          costBudget: budgetVal,
          costWarningThreshold: warning,
          costPauseThreshold: pause,
        }),
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 space-y-2 pt-3" style={{ borderTop: "1px solid var(--border-divider)" }}>
      <div className="flex items-center gap-2">
        <label className="text-xs w-20" style={{ color: "var(--text-muted)" }}>Budget ($)</label>
        <input
          type="number"
          value={budgetVal}
          onChange={(e) => setBudgetVal(Number(e.target.value))}
          className="w-20 rounded px-2 py-1 text-xs"
          style={{ border: "1px solid var(--border-default)", color: "var(--text-primary)" }}
          min={0}
          step={0.01}
        />
      </div>
      <div className="flex items-center gap-2">
        <label className="text-xs w-20" style={{ color: "var(--text-muted)" }}>Warning %</label>
        <input
          type="number"
          value={warning}
          onChange={(e) => setWarning(Number(e.target.value))}
          className="w-20 rounded px-2 py-1 text-xs"
          style={{ border: "1px solid var(--border-default)", color: "var(--text-primary)" }}
          min={1}
          max={100}
        />
      </div>
      <div className="flex items-center gap-2">
        <label className="text-xs w-20" style={{ color: "var(--text-muted)" }}>Pause %</label>
        <input
          type="number"
          value={pause}
          onChange={(e) => setPause(Number(e.target.value))}
          className="w-20 rounded px-2 py-1 text-xs"
          style={{ border: "1px solid var(--border-default)", color: "var(--text-primary)" }}
          min={1}
          max={200}
        />
      </div>
      <button
        onClick={handleSave}
        disabled={saving}
        className="rounded px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
        style={{ background: "var(--accent)" }}
      >
        {saving ? "Saving..." : "Save"}
      </button>
    </div>
  );
}
