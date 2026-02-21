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
    <div className="rounded-lg border border-gray-200 bg-white p-5">
      <h3 className="text-sm font-medium text-gray-500 mb-3">Recent Alerts</h3>
      {alerts.length === 0 ? (
        <p className="text-sm text-gray-400">No recent alerts</p>
      ) : (
        <ul className="space-y-2 max-h-64 overflow-y-auto">
          {alerts.map((alert, i) => (
            <li key={`${alert.agentId}-${i}`} className="flex items-center gap-2 text-sm">
              <span className={`inline-block h-2 w-2 rounded-full ${
                alert.alertLevel === "exceeded" ? "bg-red-500" : "bg-yellow-500"
              }`} />
              <span className="font-medium">{alert.agentName}</span>
              <span className="text-gray-500">
                {alert.alertLevel === "exceeded" ? "Budget exceeded" : "Warning"} —{" "}
                {alert.budgetUtilization.toFixed(0)}% (${alert.costSpent.toFixed(2)}/${alert.costBudget.toFixed(2)})
              </span>
              <span className="ml-auto text-xs text-gray-400">
                {new Date(alert.timestamp).toLocaleTimeString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
