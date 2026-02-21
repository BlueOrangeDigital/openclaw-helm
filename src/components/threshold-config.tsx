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
    <div className="mt-3 space-y-2 border-t border-gray-100 pt-3">
      <div className="flex items-center gap-2">
        <label className="text-xs text-gray-500 w-20">Budget ($)</label>
        <input
          type="number"
          value={budgetVal}
          onChange={(e) => setBudgetVal(Number(e.target.value))}
          className="w-20 rounded border border-gray-200 px-2 py-1 text-xs"
          min={0}
          step={0.01}
        />
      </div>
      <div className="flex items-center gap-2">
        <label className="text-xs text-gray-500 w-20">Warning %</label>
        <input
          type="number"
          value={warning}
          onChange={(e) => setWarning(Number(e.target.value))}
          className="w-20 rounded border border-gray-200 px-2 py-1 text-xs"
          min={1}
          max={100}
        />
      </div>
      <div className="flex items-center gap-2">
        <label className="text-xs text-gray-500 w-20">Pause %</label>
        <input
          type="number"
          value={pause}
          onChange={(e) => setPause(Number(e.target.value))}
          className="w-20 rounded border border-gray-200 px-2 py-1 text-xs"
          min={1}
          max={200}
        />
      </div>
      <button
        onClick={handleSave}
        disabled={saving}
        className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {saving ? "Saving..." : "Save"}
      </button>
    </div>
  );
}
