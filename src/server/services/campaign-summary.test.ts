import { describe, it, expect, vi, beforeEach } from "vitest";
import { CampaignSummaryService } from "./campaign-summary";
import type { PrismaClient } from "@prisma/client";

const mockPrisma = {
  agentInstance: {
    findMany: vi.fn(),
  },
} as unknown as PrismaClient;

describe("CampaignSummaryService", () => {
  let service: CampaignSummaryService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CampaignSummaryService(mockPrisma);
  });

  it("returns active campaigns for a user", async () => {
    vi.mocked(mockPrisma.agentInstance.findMany).mockResolvedValue([
      {
        id: "agent_1",
        state: "RUNNING",
        currentStage: "icp_research",
        lastActivityAt: new Date(),
        persona: { name: "Scout" },
        workflowTemplate: { name: "ABM BDR Campaign", stageDefinitions: [{}, {}, {}] },
        _count: { approvalRequests: 1 },
      },
    ] as never);

    const result = await service.getActiveCampaigns("user_1");

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(
      expect.objectContaining({
        agentId: "agent_1",
        agentName: "Scout",
        workflowName: "ABM BDR Campaign",
        state: "RUNNING",
        pendingApprovals: 1,
      }),
    );
    expect(mockPrisma.agentInstance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          persona: { ownerUserId: "user_1" },
          state: { in: ["RUNNING", "BLOCKED", "PAUSED"] },
        }),
        take: 5,
      }),
    );
  });

  it("excludes a specific agent when excludeAgentId is provided", async () => {
    vi.mocked(mockPrisma.agentInstance.findMany).mockResolvedValue([]);

    await service.getActiveCampaigns("user_1", "agent_exclude");

    expect(mockPrisma.agentInstance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { not: "agent_exclude" },
        }),
      }),
    );
  });

  it("returns empty array when user has no active campaigns", async () => {
    vi.mocked(mockPrisma.agentInstance.findMany).mockResolvedValue([]);
    const result = await service.getActiveCampaigns("user_1");
    expect(result).toEqual([]);
  });

  it("computes stage number from stageDefinitions", async () => {
    const stages = [
      { name: "campaign_strategy" },
      { name: "icp_research" },
      { name: "asset_creation" },
    ];
    vi.mocked(mockPrisma.agentInstance.findMany).mockResolvedValue([
      {
        id: "agent_1",
        state: "RUNNING",
        currentStage: "icp_research",
        lastActivityAt: new Date(),
        persona: { name: "Scout" },
        workflowTemplate: { name: "ABM", stageDefinitions: stages },
        _count: { approvalRequests: 0 },
      },
    ] as never);

    const result = await service.getActiveCampaigns("user_1");
    expect(result[0].stageNumber).toBe(2);
    expect(result[0].totalStages).toBe(3);
  });
});
