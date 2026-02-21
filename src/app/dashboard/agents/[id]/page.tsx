import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { AgentControls } from "@/components/agent-controls";
import { ActivityFeed } from "@/components/activity-feed";
import { ThresholdConfig } from "@/components/threshold-config";

const stateColors: Record<string, string> = {
  CREATED: "bg-gray-100 text-gray-800",
  RUNNING: "bg-green-100 text-green-800",
  BLOCKED: "bg-red-100 text-red-800",
  PAUSED: "bg-yellow-100 text-yellow-800",
  COMPLETED: "bg-blue-100 text-blue-800",
  FAILED: "bg-red-100 text-red-800",
  ARCHIVED: "bg-gray-100 text-gray-500",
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

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {agent.persona.name}
          </h1>
          <p className="text-sm text-gray-500">
            {agent.workflowTemplate.name}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={`rounded-full px-3 py-1 text-sm font-medium ${stateColors[agent.state] ?? "bg-gray-100 text-gray-800"}`}
          >
            {agent.state}
          </span>
          <Link
            href={`/dashboard/agents/${agent.id}/chat`}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
          >
            Chat
          </Link>
          <AgentControls agentId={agent.id} state={agent.state} />
        </div>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-gray-200 bg-white p-5">
          <p className="text-sm font-medium text-gray-500">Current Stage</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">
            {agent.currentStage ?? "N/A"}
          </p>
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-5">
          <p className="text-sm font-medium text-gray-500">Cost Usage</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">
            ${spent.toFixed(2)} / ${budget.toFixed(2)}
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className={`h-full rounded-full ${
                costPct >= Number(agent.costPauseThreshold) ? "bg-red-500" :
                costPct >= Number(agent.costWarningThreshold) ? "bg-yellow-500" :
                "bg-blue-500"
              }`}
              style={{ width: `${costPct}%` }}
            />
          </div>
          <ThresholdConfig
            agentId={agent.id}
            budget={budget}
            warningThreshold={Number(agent.costWarningThreshold)}
            pauseThreshold={Number(agent.costPauseThreshold)}
          />
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-5">
          <p className="text-sm font-medium text-gray-500">Polling Interval</p>
          <p className="mt-1 text-lg font-semibold text-gray-900">
            {agent.pollingIntervalMin} min
          </p>
        </div>
      </div>

      {agent.approvalRequests.length > 0 && (
        <div className="mb-6 rounded-lg border border-yellow-200 bg-yellow-50 p-5">
          <h2 className="mb-3 text-lg font-semibold text-yellow-800">
            Pending Approvals
          </h2>
          <ul className="space-y-2">
            {agent.approvalRequests.map((approval) => (
              <li
                key={approval.id}
                className="flex items-center justify-between text-sm"
              >
                <span className="text-gray-700">
                  {approval.stageName} &mdash; {approval.approvalType}
                </span>
                <span className="text-xs text-gray-500">
                  {new Date(approval.createdAt).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-lg border border-gray-200 bg-white p-5">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">
          Activity Log
        </h2>
        <ActivityFeed entries={agent.auditLogs} />
      </div>
    </div>
  );
}
