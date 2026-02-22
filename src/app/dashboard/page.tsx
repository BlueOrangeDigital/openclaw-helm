import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CampaignSummaryService } from "@/server/services/campaign-summary";
import { CampaignOverview } from "@/components/campaign-overview";
import { ActivityFeed } from "@/components/activity-feed";

export default async function DashboardOverview() {
  const session = await requireAuth();
  const campaignService = new CampaignSummaryService(prisma);

  const [campaigns, running, blocked, paused, pendingApprovals, recentLogs] =
    await Promise.all([
      campaignService.getActiveCampaigns(session.user.id),
      prisma.agentInstance.count({ where: { state: "RUNNING" } }),
      prisma.agentInstance.count({ where: { state: "BLOCKED" } }),
      prisma.agentInstance.count({ where: { state: "PAUSED" } }),
      prisma.approvalRequest.count({ where: { status: "PENDING" } }),
      prisma.auditLog.findMany({
        orderBy: { timestamp: "desc" },
        take: 10,
      }),
    ]);

  const stats = [
    { label: "Running Agents", value: running, color: "text-green-600" },
    { label: "Blocked", value: blocked, color: "text-red-600" },
    { label: "Paused", value: paused, color: "text-yellow-600" },
    {
      label: "Pending Approvals",
      value: pendingApprovals,
      color: "text-blue-600",
    },
  ];

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">
        Dashboard Overview
      </h1>

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-lg border border-gray-200 bg-white p-5"
          >
            <p className="text-sm font-medium text-gray-500">{stat.label}</p>
            <p className={`mt-1 text-3xl font-bold ${stat.color}`}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      <div className="mb-8">
        <CampaignOverview campaigns={campaigns} />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-5">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">
          Recent Activity
        </h2>
        <ActivityFeed entries={recentLogs} />
      </div>
    </div>
  );
}
