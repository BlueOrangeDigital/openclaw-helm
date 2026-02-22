// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { CampaignOverview } from "./campaign-overview";
import type { CampaignSummary } from "@/server/services/campaign-summary";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

const mockCampaign: CampaignSummary = {
  agentId: "a1",
  agentName: "Scout",
  workflowName: "ABM BDR Campaign",
  currentStage: "icp_research",
  stageNumber: 2,
  totalStages: 8,
  state: "RUNNING",
  pendingApprovals: 1,
  lastActivityAt: new Date("2026-02-22"),
};

describe("CampaignOverview", () => {
  it("renders campaign cards with correct data", () => {
    render(<CampaignOverview campaigns={[mockCampaign]} />);
    expect(screen.getByText("Scout")).toBeInTheDocument();
    expect(screen.getByText("ABM BDR Campaign")).toBeInTheDocument();
    expect(screen.getByText("Running")).toBeInTheDocument();
    expect(screen.getByText(/Stage 2 of 8/)).toBeInTheDocument();
    expect(screen.getByText(/1 pending approval/)).toBeInTheDocument();
  });

  it("shows empty state when no campaigns", () => {
    render(<CampaignOverview campaigns={[]} />);
    expect(screen.getByText("Welcome to Helm")).toBeInTheDocument();
    expect(screen.getByText("Start Your First Campaign")).toBeInTheDocument();
  });

  it("shows Start New Campaign when campaigns exist", () => {
    render(<CampaignOverview campaigns={[mockCampaign]} />);
    expect(screen.getByText("Start New Campaign")).toBeInTheDocument();
  });

  it("renders Open Chat link for each campaign", () => {
    render(<CampaignOverview campaigns={[mockCampaign]} />);
    const chatLink = screen.getByText("Open Chat");
    expect(chatLink).toBeInTheDocument();
    expect(chatLink.closest("a")).toHaveAttribute("href", "/dashboard/agents/a1/chat");
  });

  it("shows blocked state badge", () => {
    const blocked = { ...mockCampaign, state: "BLOCKED" as const };
    render(<CampaignOverview campaigns={[blocked]} />);
    expect(screen.getByText("Blocked")).toBeInTheDocument();
  });

  it("shows paused state badge", () => {
    const paused = { ...mockCampaign, state: "PAUSED" as const };
    render(<CampaignOverview campaigns={[paused]} />);
    expect(screen.getByText("Paused")).toBeInTheDocument();
  });

  it("shows fallback badge for unknown state", () => {
    const unknown = { ...mockCampaign, state: "COMPLETED" as CampaignSummary["state"] };
    render(<CampaignOverview campaigns={[unknown]} />);
    expect(screen.getByText("COMPLETED")).toBeInTheDocument();
  });

  it("hides pending approvals when zero", () => {
    const noPending = { ...mockCampaign, pendingApprovals: 0 };
    render(<CampaignOverview campaigns={[noPending]} />);
    expect(screen.queryByText(/pending approval/)).not.toBeInTheDocument();
  });

  it("pluralizes pending approvals correctly", () => {
    const multi = { ...mockCampaign, pendingApprovals: 3 };
    render(<CampaignOverview campaigns={[multi]} />);
    expect(screen.getByText("3 pending approvals")).toBeInTheDocument();
  });

  it("shows last activity date when present", () => {
    render(<CampaignOverview campaigns={[mockCampaign]} />);
    expect(screen.getByText(/Last activity:/)).toBeInTheDocument();
  });

  it("hides last activity when null", () => {
    const noActivity = { ...mockCampaign, lastActivityAt: null };
    render(<CampaignOverview campaigns={[noActivity]} />);
    expect(screen.queryByText(/Last activity:/)).not.toBeInTheDocument();
  });

  it("shows dash when currentStage is null", () => {
    const noStage = { ...mockCampaign, currentStage: null };
    render(<CampaignOverview campaigns={[noStage]} />);
    expect(screen.getByText(/Stage 2 of 8: —/)).toBeInTheDocument();
  });

  it("renders multiple campaign cards", () => {
    const campaign2 = { ...mockCampaign, agentId: "a2", agentName: "Hunter" };
    render(<CampaignOverview campaigns={[mockCampaign, campaign2]} />);
    expect(screen.getByText("Scout")).toBeInTheDocument();
    expect(screen.getByText("Hunter")).toBeInTheDocument();
  });
});
