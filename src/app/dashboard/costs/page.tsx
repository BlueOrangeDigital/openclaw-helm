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

  // Fetch time series for the burn rate chart (scoped by role)
  const timeSeries = await costTrackingService.getTimeSeries(
    { period: "day" },
    isAdmin ? undefined : user.id,
  );

  // Fetch agents for per-agent cost table (scoped by role)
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

  // Per-agent data for the cost table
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
    {
      key: "spent",
      label: "Spent",
      format: (v: unknown) => `$${(v as number).toFixed(2)}`,
    },
    {
      key: "budget",
      label: "Budget",
      format: (v: unknown) => `$${(v as number).toFixed(2)}`,
    },
    {
      key: "utilization",
      label: "Utilization",
      format: (v: unknown) => `${(v as number).toFixed(0)}%`,
    },
  ];

  // Team costs for admin view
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
    {
      key: "totalCost",
      label: "Total Cost",
      format: (v: unknown) => `$${(v as number).toFixed(2)}`,
    },
    { key: "agentCount", label: "Agents" },
    {
      key: "avgCostPerAgent",
      label: "Avg Cost/Agent",
      format: (v: unknown) => `$${(v as number).toFixed(2)}`,
    },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Costs</h1>
        <p className="text-sm text-gray-500">
          {isAdmin
            ? "Organization-wide cost overview"
            : "Your agent cost overview"}
        </p>
      </div>

      <div className="space-y-6">
        {/* Summary cards - visible to all roles */}
        <CostSummaryCards summary={summary} />

        {/* Burn rate chart - visible to all roles */}
        <BurnRateChart initialData={timeSeries.series} />

        {/* Per-user cost table - admin only */}
        {isAdmin && teamCostData.length > 0 && (
          <CostTable
            title="Cost by User"
            data={teamCostData}
            columns={teamColumns}
          />
        )}

        {/* Per-agent cost table - admin + owner */}
        {isOwner && (
          <CostTable
            title="Cost by Agent"
            data={agentCostData}
            columns={agentColumns}
          />
        )}

        {/* Alert log - admin + owner */}
        {isOwner && <AlertLog initialAlerts={[]} />}
      </div>
    </div>
  );
}
