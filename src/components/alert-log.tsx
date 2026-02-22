"use client";

import { useEffect, useState } from "react";

interface CostAlert {
  agentId: string;
  agentName: string;
  alertLevel: "warning" | "exceeded";
  budgetUtilization: number;
  costSpent: number;
  costBudget: number;
  timestamp: string;
}

export function AlertLog({ initialAlerts }: { initialAlerts: CostAlert[] }) {
  const [alerts, setAlerts] = useState<CostAlert[]>(initialAlerts);

  useEffect(() => {
    const eventSource = new EventSource("/api/sse?channel=costs");
    eventSource.addEventListener("cost_alert", (event) => {
      const alert = JSON.parse(event.data) as CostAlert;
      setAlerts((prev) => [{ ...alert, timestamp: new Date().toISOString() }, ...prev].slice(0, 50));
    });
    return () => eventSource.close();
  }, []);

  return (
    <div
      className="rounded-lg bg-white p-5"
      style={{ border: "1px solid rgba(15,29,47,0.08)" }}
    >
      <h3 className="text-sm font-medium mb-3" style={{ color: "#94A3B8" }}>
        Recent Alerts
      </h3>
      {alerts.length === 0 ? (
        <p className="text-sm" style={{ color: "#94A3B8" }}>
          No recent alerts
        </p>
      ) : (
        <ul className="space-y-2 max-h-64 overflow-y-auto">
          {alerts.map((alert, i) => (
            <li key={`${alert.agentId}-${i}`} className="flex items-center gap-2 text-sm">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{
                  background: alert.alertLevel === "exceeded" ? "#DC2626" : "#CA8A04",
                }}
              />
              <span className="font-medium" style={{ color: "#0F1D2F" }}>
                {alert.agentName}
              </span>
              <span style={{ color: "#94A3B8" }}>
                {alert.alertLevel === "exceeded" ? "Budget exceeded" : "Warning"} —{" "}
                {alert.budgetUtilization.toFixed(0)}% (${alert.costSpent.toFixed(2)}/${alert.costBudget.toFixed(2)})
              </span>
              <span className="ml-auto text-xs" style={{ color: "#94A3B8" }}>
                {new Date(alert.timestamp).toLocaleTimeString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
