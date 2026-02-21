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
    <div className="rounded-lg border border-gray-200 bg-white p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-500">Burn Rate</h3>
        <div className="flex gap-1">
          {(["day", "week", "month"] as const).map((p) => (
            <button
              key={p}
              onClick={() => handlePeriodChange(p)}
              className={`rounded px-3 py-1 text-xs font-medium ${
                period === p
                  ? "bg-blue-100 text-blue-700"
                  : "text-gray-500 hover:bg-gray-100"
              }`}
            >
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={data}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="date" tick={{ fontSize: 12 }} />
          <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => `$${v}`} />
          <Tooltip formatter={(value) => [`$${Number(value).toFixed(4)}`, "Cost"]} />
          <Area
            type="monotone"
            dataKey="cost"
            stroke="#3b82f6"
            fill="#3b82f6"
            fillOpacity={0.1}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
