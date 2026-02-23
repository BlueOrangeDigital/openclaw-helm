import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { AgentControls } from "@/components/agent-controls";
import { ActivityFeed } from "@/components/activity-feed";
import { ThresholdConfig } from "@/components/threshold-config";
import { PollingIntervalConfig } from "@/components/polling-interval-config";
import type { StageDefinition } from "@/types/workflow";

const stateStyles: Record<string, { bg: string; color: string }> = {
  CREATED: { bg: "rgba(15,29,47,0.06)", color: "#94A3B8" },
  RUNNING: { bg: "rgba(22,163,74,0.1)", color: "#16A34A" },
  BLOCKED: { bg: "rgba(220,38,38,0.1)", color: "#DC2626" },
  PAUSED: { bg: "rgba(202,138,4,0.1)", color: "#CA8A04" },
  COMPLETED: { bg: "rgba(255,107,44,0.1)", color: "#FF6B2C" },
  FAILED: { bg: "rgba(220,38,38,0.1)", color: "#DC2626" },
  ARCHIVED: { bg: "rgba(15,29,47,0.06)", color: "#94A3B8" },
};

const LOG_PAGE_SIZE = 10;

export default async function AgentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireAuth();
  const { id } = await params;
  const sp = await searchParams;
  const logPage = Math.max(1, Number(sp.logPage) || 1);
  const logSkip = (logPage - 1) * LOG_PAGE_SIZE;

  const [agentResult, totalLogs] = await Promise.all([
    prisma.agentInstance.findUnique({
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
          take: LOG_PAGE_SIZE,
          skip: logSkip,
        },
      },
    }),
    prisma.auditLog.count({ where: { agentInstanceId: id } }),
  ]);

  const agent = agentResult;
  const totalLogPages = Math.max(1, Math.ceil(totalLogs / LOG_PAGE_SIZE));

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

  const stages = agent.workflowTemplate.stageDefinitions as unknown as StageDefinition[];
  const currentStage = stages.find((s) => s.name === agent.currentStage);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1
            className="text-2xl font-bold"
            style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
          >
            {agent.persona.name}
          </h1>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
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
            style={{ background: "var(--accent)" }}
          >
            Chat
          </Link>
          <AgentControls agentId={agent.id} state={agent.state} />
        </div>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div
          className="rounded-lg p-5"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
            Current Stage
          </p>
          <p className="mt-1 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
            {agent.currentStage ?? "N/A"}
          </p>
          {currentStage?.description && (
            <p className="mt-2 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {currentStage.description}
            </p>
          )}
        </div>

        <div
          className="rounded-lg p-5"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
            Cost Usage
          </p>
          <p className="mt-1 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
            ${spent.toFixed(2)} / ${budget.toFixed(2)}
          </p>
          <div
            className="mt-2 h-2 w-full overflow-hidden rounded-full"
            style={{ background: "var(--bar-track)" }}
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
          className="rounded-lg p-5"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
            Polling Interval
          </p>
          <p className="mt-1 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
            {agent.pollingIntervalMin} min
          </p>
          <PollingIntervalConfig
            agentId={agent.id}
            intervalMin={agent.pollingIntervalMin}
          />
        </div>
      </div>

      {agent.approvalRequests.length > 0 && (
        <div
          className="mb-6 rounded-lg p-5"
          style={{
            border: "1px solid var(--accent-border)",
            background: "var(--accent-bg)",
          }}
        >
          <h2
            className="mb-3 text-lg font-semibold"
            style={{ color: "var(--accent)" }}
          >
            Pending Approvals
          </h2>
          <ul className="space-y-2">
            {agent.approvalRequests.map((approval) => (
              <li
                key={approval.id}
                className="flex items-center justify-between text-sm"
              >
                <span style={{ color: "var(--text-primary)" }}>
                  {approval.stageName} &mdash; {approval.approvalType}
                </span>
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  {new Date(approval.createdAt).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div
        className="rounded-lg bg-white p-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
      >
        <h2
          className="mb-4 text-lg font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          Activity Log
        </h2>
        <ActivityFeed entries={agent.auditLogs} />
        {totalLogPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t pt-4" style={{ borderColor: "var(--border-divider)" }}>
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              Page {logPage} of {totalLogPages} ({totalLogs} entries)
            </span>
            <div className="flex gap-2">
              {logPage > 1 && (
                <Link
                  href={`/dashboard/agents/${agent.id}?logPage=${logPage - 1}`}
                  className="rounded border px-3 py-1 text-xs font-medium"
                  style={{ borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                >
                  &larr; Prev
                </Link>
              )}
              {logPage < totalLogPages && (
                <Link
                  href={`/dashboard/agents/${agent.id}?logPage=${logPage + 1}`}
                  className="rounded border px-3 py-1 text-xs font-medium"
                  style={{ borderColor: "var(--border-default)", color: "var(--text-primary)" }}
                >
                  Next &rarr;
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
