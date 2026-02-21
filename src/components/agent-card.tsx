import Link from "next/link";
import type { Decimal } from "@prisma/client/runtime/library";

const stateColors: Record<string, string> = {
  CREATED: "bg-gray-100 text-gray-800",
  RUNNING: "bg-green-100 text-green-800",
  BLOCKED: "bg-red-100 text-red-800",
  PAUSED: "bg-yellow-100 text-yellow-800",
  COMPLETED: "bg-blue-100 text-blue-800",
  FAILED: "bg-red-100 text-red-800",
  ARCHIVED: "bg-gray-100 text-gray-500",
};

interface AgentCardProps {
  agent: {
    id: string;
    state: string;
    costSpent: Decimal;
    costBudget: Decimal;
    lastActivityAt: Date | null;
    persona: { name: string };
    workflowTemplate: { name: string };
  };
}

export function AgentCard({ agent }: AgentCardProps) {
  const spent = Number(agent.costSpent);
  const budget = Number(agent.costBudget);
  const costPct = budget > 0 ? Math.min((spent / budget) * 100, 100) : 0;

  return (
    <Link
      href={`/dashboard/agents/${agent.id}`}
      className="block rounded-lg border border-gray-200 bg-white p-5 transition-shadow hover:shadow-md"
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold text-gray-900">{agent.persona.name}</h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${stateColors[agent.state] ?? "bg-gray-100 text-gray-800"}`}
        >
          {agent.state}
        </span>
      </div>
      <p className="mb-3 text-sm text-gray-500">
        {agent.workflowTemplate.name}
      </p>
      <div className="mb-1 flex justify-between text-xs text-gray-500">
        <span>Cost</span>
        <span>
          ${spent.toFixed(2)} / ${budget.toFixed(2)}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
        <div
          className="h-full rounded-full bg-blue-500"
          style={{ width: `${costPct}%` }}
        />
      </div>
      {agent.lastActivityAt && (
        <p className="mt-3 text-xs text-gray-400">
          Last active:{" "}
          {new Date(agent.lastActivityAt).toLocaleDateString()}
        </p>
      )}
    </Link>
  );
}
