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
      className="rounded-lg bg-white p-5"
      style={{ border: "1px solid rgba(15,29,47,0.08)" }}
    >
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-medium" style={{ color: "#94A3B8" }}>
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
                  ? { background: "rgba(255,107,44,0.1)", color: "#FF6B2C" }
                  : { color: "#94A3B8" }
              }
            >
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(15,29,47,0.06)" />
          <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#94A3B8" }} />
          <YAxis tick={{ fontSize: 12, fill: "#94A3B8" }} tickFormatter={(v) => `$${v}`} />
          <Tooltip formatter={(value) => [`$${Number(value).toFixed(4)}`, "Cost"]} />
          <Area
            type="monotone"
            dataKey="cost"
            stroke="#FF6B2C"
            fill="#FF6B2C"
            fillOpacity={0.08}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
