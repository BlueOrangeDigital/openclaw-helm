import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { costTrackingService } from "@/server/services/cost-tracking";
import { CostSummaryCards } from "@/components/cost-summary-cards";
import { BurnRateChart } from "@/components/burn-rate-chart";
import { CostTable } from "@/components/cost-table";
import { AlertLog } from "@/components/alert-log";

export default async function CostsPage() {
  const session = await requireAuth();
  const user = session.user;
  const isAdmin = user.role === "ADMIN";
  const isOwner = user.role === "OWNER" || isAdmin;

  const timeSeries = await costTrackingService.getTimeSeries(
    { period: "day" },
    isAdmin ? undefined : user.id,
  );

  const agentWhere = isAdmin
    ? {}
    : { persona: { ownerUserId: user.id } };

  const agents = await prisma.agentInstance.findMany({
    where: agentWhere,
    include: { persona: true, workflowTemplate: true },
    orderBy: { costSpent: "desc" },
  });

  const activeAgents = agents.filter(
    (a) => a.state === "RUNNING" || a.state === "CREATED",
  ).length;

  const totalSpent = agents.reduce((sum, a) => sum + Number(a.costSpent), 0);
  const totalBudget = agents.reduce((sum, a) => sum + Number(a.costBudget), 0);

  const summary = {
    totalCost: totalSpent,
    totalTokens: timeSeries.total.tokens,
    activeAgents,
    avgCostPerAgent: activeAgents > 0 ? totalSpent / activeAgents : 0,
  };

  const agentCostData = agents.map((a) => ({
    name: a.persona.name,
    workflow: a.workflowTemplate.name,
    state: a.state,
    spent: Number(a.costSpent),
    budget: Number(a.costBudget),
    utilization:
      Number(a.costBudget) > 0
        ? (Number(a.costSpent) / Number(a.costBudget)) * 100
        : 0,
  }));

  const agentColumns = [
    { key: "name", label: "Agent" },
    { key: "workflow", label: "Workflow" },
    { key: "state", label: "State" },
    { key: "spent", label: "Spent", format: "currency" as const },
    { key: "budget", label: "Budget", format: "currency" as const },
    { key: "utilization", label: "Utilization", format: "percent" as const },
  ];

  let teamCostData: Record<string, unknown>[] = [];
  if (isAdmin) {
    const teamCosts = await costTrackingService.getTeamCosts();
    teamCostData = teamCosts.users.map((u) => ({
      name: u.name,
      totalCost: u.totalCost,
      agentCount: u.agentCount,
      avgCostPerAgent: u.avgCostPerAgent,
    }));
  }

  const teamColumns = [
    { key: "name", label: "User" },
    { key: "totalCost", label: "Total Cost", format: "currency" as const },
    { key: "agentCount", label: "Agents" },
    { key: "avgCostPerAgent", label: "Avg Cost/Agent", format: "currency" as const },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
        >
          Costs
        </h1>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          {isAdmin
            ? "Organization-wide cost overview"
            : "Your agent cost overview"}
        </p>
      </div>

      <div className="space-y-6">
        <CostSummaryCards summary={summary} />
        <BurnRateChart initialData={timeSeries.series} />

        {isAdmin && teamCostData.length > 0 && (
          <CostTable
            title="Cost by User"
            data={teamCostData}
            columns={teamColumns}
          />
        )}

        {isOwner && (
          <CostTable
            title="Cost by Agent"
            data={agentCostData}
            columns={agentColumns}
          />
        )}

        {isOwner && <AlertLog initialAlerts={[]} />}
      </div>
    </div>
  );
}
