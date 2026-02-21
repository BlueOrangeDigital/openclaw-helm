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
        <div key={card.label} className="rounded-lg border border-gray-200 bg-white p-5">
          <p className="text-sm font-medium text-gray-500">{card.label}</p>
          <p className="mt-1 text-2xl font-semibold text-gray-900">{card.value}</p>
        </div>
      ))}
    </div>
  );
}
