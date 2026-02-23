interface CostSummary {
  totalCost: number;
  totalTokens: number;
  activeAgents: number;
  avgCostPerAgent: number;
}

export function CostSummaryCards({ summary }: { summary: CostSummary }) {
  const cards = [
    { label: "Total Spend", value: `$${summary.totalCost.toFixed(2)}` },
    { label: "Active Agents", value: summary.activeAgents.toString() },
    { label: "Avg Cost/Agent", value: `$${summary.avgCostPerAgent.toFixed(2)}` },
    { label: "Total Tokens", value: summary.totalTokens.toLocaleString() },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.label}
          className="rounded-lg p-5"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
            {card.label}
          </p>
          <p className="mt-1 text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>
            {card.value}
          </p>
        </div>
      ))}
    </div>
  );
}
