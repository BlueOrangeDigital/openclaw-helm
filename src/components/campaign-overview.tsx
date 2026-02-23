"use client";

import Link from "next/link";
import type { CampaignSummary } from "@/server/services/campaign-summary";

const STATE_BADGES: Record<string, { label: string; bg: string; color: string }> = {
  RUNNING: { label: "Running", bg: "rgba(22,163,74,0.1)", color: "#16A34A" },
  BLOCKED: { label: "Blocked", bg: "rgba(220,38,38,0.1)", color: "#DC2626" },
  PAUSED: { label: "Paused", bg: "rgba(202,138,4,0.1)", color: "#CA8A04" },
};

interface CampaignOverviewProps {
  campaigns: CampaignSummary[];
}

export function CampaignOverview({ campaigns }: CampaignOverviewProps) {
  if (campaigns.length === 0) {
    return (
      <div
        className="rounded-lg border-2 border-dashed p-8 text-center"
        style={{ borderColor: "var(--border-default)" }}
      >
        <h2 className="text-lg font-medium" style={{ color: "var(--text-primary)" }}>
          Welcome to Helm
        </h2>
        <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>
          You don&apos;t have any active campaigns yet.
        </p>
        <Link
          href="/dashboard/agents"
          className="mt-4 inline-block rounded-md px-4 py-2 text-sm font-medium text-white"
          style={{ background: "var(--accent)" }}
        >
          Start Your First Campaign
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-medium" style={{ color: "var(--text-primary)" }}>
          Active Agents
        </h2>
        <Link
          href="/dashboard/agents"
          className="rounded-md px-3 py-1.5 text-sm font-medium text-white"
          style={{ background: "var(--accent)" }}
        >
          Create New Agent
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {campaigns.map((campaign) => {
          const badge = STATE_BADGES[campaign.state] ?? {
            label: campaign.state,
            bg: "rgba(15,29,47,0.06)",
            color: "#94A3B8",
          };
          return (
            <div
              key={campaign.agentId}
              className="rounded-lg bg-white p-4 shadow-sm"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
            >
              <div className="flex items-start justify-between">
                <h3 className="font-medium" style={{ color: "var(--text-primary)" }}>
                  {campaign.agentName}
                </h3>
                <span
                  className="rounded-full px-2 py-0.5 text-xs font-medium"
                  style={{ background: badge.bg, color: badge.color }}
                >
                  {badge.label}
                </span>
              </div>
              <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
                {campaign.workflowName}
              </p>
              <p className="mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                Stage {campaign.stageNumber} of {campaign.totalStages}:{" "}
                {campaign.currentStage ?? "—"}
              </p>
              {campaign.pendingApprovals > 0 && (
                <p
                  className="mt-1 text-sm font-medium"
                  style={{ color: "var(--accent)" }}
                >
                  {campaign.pendingApprovals} pending approval
                  {campaign.pendingApprovals > 1 ? "s" : ""}
                </p>
              )}
              {campaign.lastActivityAt && (
                <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
                  Last activity:{" "}
                  {new Date(campaign.lastActivityAt).toLocaleDateString()}
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <Link
                  href={`/dashboard/agents/${campaign.agentId}/chat`}
                  className="text-xs font-medium"
                  style={{ color: "var(--accent)" }}
                >
                  Open Chat
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
