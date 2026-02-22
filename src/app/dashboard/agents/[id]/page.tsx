import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { AgentControls } from "@/components/agent-controls";
import { ActivityFeed } from "@/components/activity-feed";
import { ThresholdConfig } from "@/components/threshold-config";

const stateStyles: Record<string, { bg: string; color: string }> = {
  CREATED: { bg: "rgba(15,29,47,0.06)", color: "#94A3B8" },
  RUNNING: { bg: "rgba(22,163,74,0.1)", color: "#16A34A" },
  BLOCKED: { bg: "rgba(220,38,38,0.1)", color: "#DC2626" },
  PAUSED: { bg: "rgba(202,138,4,0.1)", color: "#CA8A04" },
  COMPLETED: { bg: "rgba(255,107,44,0.1)", color: "#FF6B2C" },
  FAILED: { bg: "rgba(220,38,38,0.1)", color: "#DC2626" },
  ARCHIVED: { bg: "rgba(15,29,47,0.06)", color: "#94A3B8" },
};

export default async function AgentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAuth();
  const { id } = await params;

  const agent = await prisma.agentInstance.findUnique({
    where: { id },
    include: {
      persona: true,
      workflowTemplate: true,
      approvalRequests: {
        where: { status: "PENDING" },
        orderBy: { createdAt: "desc" },
        take: 5,
      },
      auditLogs: {
        orderBy: { timestamp: "desc" },
        take: 20,
      },
    },
  });

  if (!agent) notFound();

  if (
    session.user.role !== "ADMIN" &&
    agent.persona.ownerUserId !== session.user.id
  ) {
    notFound();
  }

  const spent = Number(agent.costSpent);
  const budget = Number(agent.costBudget);
  const costPct = budget > 0 ? Math.min((spent / budget) * 100, 100) : 0;
  const style = stateStyles[agent.state] ?? stateStyles.CREATED;

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1
            className="text-2xl font-bold"
            style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
          >
            {agent.persona.name}
          </h1>
          <p className="text-sm" style={{ color: "#94A3B8" }}>
            {agent.workflowTemplate.name}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className="rounded-full px-3 py-1 text-sm font-medium"
            style={{ background: style.bg, color: style.color }}
          >
            {agent.state}
          </span>
          <Link
            href={`/dashboard/agents/${agent.id}/chat`}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-white"
            style={{ background: "#FF6B2C" }}
          >
            Chat
          </Link>
          <AgentControls agentId={agent.id} state={agent.state} />
        </div>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div
          className="rounded-lg bg-white p-5"
          style={{ border: "1px solid rgba(15,29,47,0.08)" }}
        >
          <p className="text-sm font-medium" style={{ color: "#94A3B8" }}>
            Current Stage
          </p>
          <p className="mt-1 text-lg font-semibold" style={{ color: "#0F1D2F" }}>
            {agent.currentStage ?? "N/A"}
          </p>
        </div>

        <div
          className="rounded-lg bg-white p-5"
          style={{ border: "1px solid rgba(15,29,47,0.08)" }}
        >
          <p className="text-sm font-medium" style={{ color: "#94A3B8" }}>
            Cost Usage
          </p>
          <p className="mt-1 text-lg font-semibold" style={{ color: "#0F1D2F" }}>
            ${spent.toFixed(2)} / ${budget.toFixed(2)}
          </p>
          <div
            className="mt-2 h-2 w-full overflow-hidden rounded-full"
            style={{ background: "rgba(15,29,47,0.06)" }}
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${costPct}%`,
                background:
                  costPct >= Number(agent.costPauseThreshold)
                    ? "#DC2626"
                    : costPct >= Number(agent.costWarningThreshold)
                      ? "#CA8A04"
                      : "#FF6B2C",
              }}
            />
          </div>
          <ThresholdConfig
            agentId={agent.id}
            budget={budget}
            warningThreshold={Number(agent.costWarningThreshold)}
            pauseThreshold={Number(agent.costPauseThreshold)}
          />
        </div>

        <div
          className="rounded-lg bg-white p-5"
          style={{ border: "1px solid rgba(15,29,47,0.08)" }}
        >
          <p className="text-sm font-medium" style={{ color: "#94A3B8" }}>
            Polling Interval
          </p>
          <p className="mt-1 text-lg font-semibold" style={{ color: "#0F1D2F" }}>
            {agent.pollingIntervalMin} min
          </p>
        </div>
      </div>

      {agent.approvalRequests.length > 0 && (
        <div
          className="mb-6 rounded-lg p-5"
          style={{
            border: "1px solid rgba(255,107,44,0.2)",
            background: "rgba(255,107,44,0.04)",
          }}
        >
          <h2
            className="mb-3 text-lg font-semibold"
            style={{ color: "#FF6B2C" }}
          >
            Pending Approvals
          </h2>
          <ul className="space-y-2">
            {agent.approvalRequests.map((approval) => (
              <li
                key={approval.id}
                className="flex items-center justify-between text-sm"
              >
                <span style={{ color: "#0F1D2F" }}>
                  {approval.stageName} &mdash; {approval.approvalType}
                </span>
                <span className="text-xs" style={{ color: "#94A3B8" }}>
                  {new Date(approval.createdAt).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div
        className="rounded-lg bg-white p-5"
        style={{ border: "1px solid rgba(15,29,47,0.08)" }}
      >
        <h2
          className="mb-4 text-lg font-semibold"
          style={{ color: "#0F1D2F" }}
        >
          Activity Log
        </h2>
        <ActivityFeed entries={agent.auditLogs} />
      </div>
    </div>
  );
}
