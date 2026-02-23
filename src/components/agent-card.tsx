import Link from "next/link";
import type { Decimal } from "@prisma/client/runtime/library";
import { AgentCardActions } from "@/components/agent-card-actions";

const stateStyles: Record<string, { bg: string; color: string }> = {
  CREATED: { bg: "rgba(15,29,47,0.06)", color: "#94A3B8" },
  RUNNING: { bg: "rgba(22,163,74,0.1)", color: "#16A34A" },
  BLOCKED: { bg: "rgba(220,38,38,0.1)", color: "#DC2626" },
  PAUSED: { bg: "rgba(202,138,4,0.1)", color: "#CA8A04" },
  COMPLETED: { bg: "rgba(255,107,44,0.1)", color: "#FF6B2C" },
  FAILED: { bg: "rgba(220,38,38,0.1)", color: "#DC2626" },
  ARCHIVED: { bg: "rgba(15,29,47,0.06)", color: "#94A3B8" },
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
  const style = stateStyles[agent.state] ?? stateStyles.CREATED;

  return (
    <div
      className="rounded-lg p-5 transition-shadow hover:shadow-md"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
    >
      <Link href={`/dashboard/agents/${agent.id}`}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold" style={{ color: "var(--text-primary)" }}>
            {agent.persona.name}
          </h3>
          <span
            className="rounded-full px-2.5 py-0.5 text-xs font-medium"
            style={{ background: style.bg, color: style.color }}
          >
            {agent.state}
          </span>
        </div>
        <p className="mb-3 text-sm" style={{ color: "var(--text-muted)" }}>
          {agent.workflowTemplate.name}
        </p>
        <div className="mb-1 flex justify-between text-xs" style={{ color: "var(--text-muted)" }}>
          <span>Cost</span>
          <span>
            ${spent.toFixed(2)} / ${budget.toFixed(2)}
          </span>
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded-full"
          style={{ background: "var(--bar-track)" }}
        >
          <div
            className="h-full rounded-full"
            style={{ width: `${costPct}%`, background: "var(--accent)" }}
          />
        </div>
        {agent.lastActivityAt && (
          <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
            Last active:{" "}
            {new Date(agent.lastActivityAt).toLocaleDateString()}
          </p>
        )}
      </Link>
      <AgentCardActions agentId={agent.id} state={agent.state} />
    </div>
  );
}
