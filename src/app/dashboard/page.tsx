import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CampaignSummaryService } from "@/server/services/campaign-summary";
import { CampaignOverview } from "@/components/campaign-overview";
import { ActivityFeed } from "@/components/activity-feed";
import Link from "next/link";

export default async function DashboardOverview() {
  const session = await requireAuth();
  const campaignService = new CampaignSummaryService(prisma);

  const [campaigns, running, blocked, paused, pendingApprovals, recentLogs, costByAgent] =
    await Promise.all([
      campaignService.getActiveCampaigns(session.user.id),
      prisma.agentInstance.count({ where: { state: "RUNNING" } }),
      prisma.agentInstance.count({ where: { state: "BLOCKED" } }),
      prisma.agentInstance.count({ where: { state: "PAUSED" } }),
      prisma.approvalRequest.count({ where: { status: "PENDING" } }),
      prisma.auditLog.findMany({
        orderBy: { timestamp: "desc" },
        take: 5,
      }),
      prisma.costEvent.groupBy({
        by: ["agentInstanceId"],
        _sum: { cost: true },
        _count: true,
        where: { agentInstanceId: { not: null } },
        orderBy: { _sum: { cost: "desc" } },
        take: 5,
      }),
    ]);

  // Resolve agent names for the cost table
  const agentIds = costByAgent
    .map((r) => r.agentInstanceId)
    .filter((id): id is string => id !== null);
  const agents = agentIds.length > 0
    ? await prisma.agentInstance.findMany({
        where: { id: { in: agentIds } },
        include: { workflowTemplate: { select: { name: true } }, persona: { select: { name: true } } },
      })
    : [];
  const agentMap = new Map(agents.map((a) => [a.id, a]));

  const stats = [
    { label: "Running Agents", value: running, color: "#16A34A" },
    { label: "Blocked", value: blocked, color: "#DC2626" },
    { label: "Paused", value: paused, color: "#CA8A04" },
    { label: "Pending Approvals", value: pendingApprovals, color: "#FF6B2C" },
  ];

  return (
    <div>
      <h1
        className="mb-6 text-2xl font-bold"
        style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
      >
        Dashboard Overview
      </h1>

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-lg p-5"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
          >
            <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
              {stat.label}
            </p>
            <p
              className="mt-1 text-3xl font-bold"
              style={{ color: stat.color }}
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mb-8">
        <CampaignOverview campaigns={campaigns} />
      </div>

      <div
        className="mb-8 rounded-lg p-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2
            className="text-lg font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            Cost by Agent
          </h2>
          <Link
            href="/dashboard/costs"
            className="text-sm font-medium hover:underline"
            style={{ color: "var(--accent)" }}
          >
            View All Costs &rarr;
          </Link>
        </div>
        {costByAgent.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>No cost data yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--border-divider)" }}>
                <th className="pb-2 text-left font-medium" style={{ color: "var(--text-muted)" }}>Agent</th>
                <th className="pb-2 text-right font-medium" style={{ color: "var(--text-muted)" }}>Calls</th>
                <th className="pb-2 text-right font-medium" style={{ color: "var(--text-muted)" }}>Total Cost</th>
              </tr>
            </thead>
            <tbody>
              {costByAgent.map((row) => {
                const agent = row.agentInstanceId ? agentMap.get(row.agentInstanceId) : null;
                const label = agent
                  ? `${agent.persona.name} / ${agent.workflowTemplate.name}`
                  : row.agentInstanceId ?? "Unknown";
                return (
                  <tr
                    key={row.agentInstanceId}
                    className="border-b last:border-0"
                    style={{ borderColor: "var(--border-divider)" }}
                  >
                    <td className="py-2" style={{ color: "var(--text-primary)" }}>{label}</td>
                    <td className="py-2 text-right" style={{ color: "var(--text-secondary)" }}>{row._count}</td>
                    <td className="py-2 text-right font-medium" style={{ color: "var(--text-primary)" }}>
                      ${Number(row._sum.cost ?? 0).toFixed(4)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div
        className="rounded-lg p-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2
            className="text-lg font-semibold"
            style={{ color: "var(--text-primary)" }}
          >
            Recent Activity
          </h2>
          <Link
            href="/dashboard/audit"
            className="text-sm font-medium hover:underline"
            style={{ color: "var(--accent)" }}
          >
            View All Activity Logs &rarr;
          </Link>
        </div>
        <ActivityFeed entries={recentLogs} />
      </div>
    </div>
  );
}
