"use client";

import Link from "next/link";
import type { CampaignSummary } from "@/server/services/campaign-summary";

const STATE_BADGES: Record<string, { label: string; className: string }> = {
  RUNNING: { label: "Running", className: "bg-green-100 text-green-800" },
  BLOCKED: { label: "Blocked", className: "bg-red-100 text-red-800" },
  PAUSED: { label: "Paused", className: "bg-yellow-100 text-yellow-800" },
};

interface CampaignOverviewProps {
  campaigns: CampaignSummary[];
}

export function CampaignOverview({ campaigns }: CampaignOverviewProps) {
  if (campaigns.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center">
        <h2 className="text-lg font-medium text-gray-900">Welcome to Helm</h2>
        <p className="mt-2 text-sm text-gray-500">
          You don&apos;t have any active campaigns yet.
        </p>
        <Link
          href="/dashboard/agents"
          className="mt-4 inline-block rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Start Your First Campaign
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-medium text-gray-900">
          Active Campaigns
        </h2>
        <Link
          href="/dashboard/agents"
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          Start New Campaign
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {campaigns.map((campaign) => {
          const badge = STATE_BADGES[campaign.state] ?? {
            label: campaign.state,
            className: "bg-gray-100 text-gray-800",
          };
          return (
            <div
              key={campaign.agentId}
              className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-start justify-between">
                <h3 className="font-medium text-gray-900">
                  {campaign.agentName}
                </h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
                >
                  {badge.label}
                </span>
              </div>
              <p className="mt-1 text-sm text-gray-500">
                {campaign.workflowName}
              </p>
              <p className="mt-1 text-sm text-gray-600">
                Stage {campaign.stageNumber} of {campaign.totalStages}:{" "}
                {campaign.currentStage ?? "—"}
              </p>
              {campaign.pendingApprovals > 0 && (
                <p className="mt-1 text-sm font-medium text-orange-600">
                  {campaign.pendingApprovals} pending approval
                  {campaign.pendingApprovals > 1 ? "s" : ""}
                </p>
              )}
              {campaign.lastActivityAt && (
                <p className="mt-2 text-xs text-gray-400">
                  Last activity:{" "}
                  {new Date(campaign.lastActivityAt).toLocaleDateString()}
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <Link
                  href={`/dashboard/agents/${campaign.agentId}/chat`}
                  className="text-xs text-blue-600 hover:text-blue-800"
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
