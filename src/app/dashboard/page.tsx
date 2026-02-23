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
    { label: "Running Agents", value: running, color: "#16A34A" },
    { label: "Blocked", value: blocked, color: "#DC2626" },
    { label: "Paused", value: paused, color: "#CA8A04" },
    { label: "Pending Approvals", value: pendingApprovals, color: "#FF6B2C" },
  ];

  return (
    <div>
      <h1
        className="mb-6 text-2xl font-bold"
        style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
      >
        Dashboard Overview
      </h1>

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-lg bg-white p-5"
            style={{ border: "1px solid rgba(15,29,47,0.08)" }}
          >
            <p className="text-sm font-medium" style={{ color: "#94A3B8" }}>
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
        className="rounded-lg bg-white p-5"
        style={{ border: "1px solid rgba(15,29,47,0.08)" }}
      >
        <h2
          className="mb-4 text-lg font-semibold"
          style={{ color: "#0F1D2F" }}
        >
          Recent Activity
        </h2>
        <ActivityFeed entries={recentLogs} />
      </div>
    </div>
  );
}
