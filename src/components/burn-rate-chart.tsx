"use client";

import { useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface BurnRateChartProps {
  initialData: { date: string; cost: number; tokens: number }[];
}

export function BurnRateChart({ initialData }: BurnRateChartProps) {
  const [period, setPeriod] = useState<"day" | "week" | "month">("day");
  const [data, setData] = useState(initialData);

  const handlePeriodChange = async (newPeriod: "day" | "week" | "month") => {
    setPeriod(newPeriod);
    try {
      const res = await fetch(`/api/costs/time-series?period=${newPeriod}`);
      if (res.ok) {
        const json = await res.json();
        setData(json.series);
      }
    } catch {
      // Keep existing data on error
    }
  };

  return (
    <div
      className="rounded-lg p-5"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
    >
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
          Burn Rate
        </h3>
        <div className="flex gap-1">
          {(["day", "week", "month"] as const).map((p) => (
            <button
              key={p}
              onClick={() => handlePeriodChange(p)}
              className="rounded px-3 py-1 text-xs font-medium"
              style={
                period === p
                  ? { background: "rgba(255,107,44,0.1)", color: "var(--accent)" }
                  : { color: "var(--text-muted)" }
              }
            >
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-divider)" />
          <XAxis dataKey="date" tick={{ fontSize: 12, fill: "var(--text-muted)" }} />
          <YAxis tick={{ fontSize: 12, fill: "var(--text-muted)" }} tickFormatter={(v) => `$${v}`} />
          <Tooltip formatter={(value) => [`$${Number(value).toFixed(4)}`, "Cost"]} />
          <Area
            type="monotone"
            dataKey="cost"
            stroke="var(--accent)"
            fill="var(--accent)"
            fillOpacity={0.08}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
