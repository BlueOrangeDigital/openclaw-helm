import { describe, it, expect, vi, beforeEach } from "vitest";
import { CostTrackingService } from "./cost-tracking";
import type { CostEventMetadata } from "./cost-tracking";
import type { PrismaClient, AgentInstance } from "@prisma/client";
import { AgentState, Prisma } from "@prisma/client";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { SlackAdapter } from "../integrations/slack/adapter";

const mockPrisma = {
  agentInstance: {
    findUniqueOrThrow: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
  },
  costEvent: {
    create: vi.fn(),
    findMany: vi.fn(),
    groupBy: vi.fn(),
    aggregate: vi.fn(),
  },
  user: {
    findMany: vi.fn(),
  },
} as unknown as PrismaClient;

const mockLifecycle = {
  transition: vi.fn(),
} as unknown as AgentLifecycleService;

const mockSlack = {
  callTool: vi.fn(),
} as unknown as SlackAdapter;

const makeAgent = (overrides: Partial<AgentInstance> = {}): AgentInstance => ({
  id: "agent_1",
  personaId: "persona_1",
  workflowTemplateId: "wf_1",
  workflowVersion: 1,
  state: AgentState.RUNNING,
  currentStage: null,
  stageContext: {},
  costBudget: new Prisma.Decimal(10),
  costSpent: new Prisma.Decimal(0),
  costWarningThreshold: new Prisma.Decimal(75),
  costPauseThreshold: new Prisma.Decimal(100),
  costWarningNotifiedAt: null,
  pollingIntervalMin: 30,
  lastActivityAt: null,
  slackThreadTs: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const defaultMetadata: CostEventMetadata = {
  userId: "user_1",
  workflowTemplateId: "wf_1",
  inputTokens: 500,
  outputTokens: 200,
};

describe("CostTrackingService", () => {
  let service: CostTrackingService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CostTrackingService(mockPrisma, mockLifecycle, mockSlack);
  });

  describe("recordUsage", () => {
    it("creates a CostEvent record alongside incrementing costSpent", async () => {
      const updated = makeAgent({ costSpent: new Prisma.Decimal(2.5) });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(updated);
      vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);

      await service.recordUsage("agent_1", 2.5, defaultMetadata);

      expect(mockPrisma.costEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          agentInstanceId: "agent_1",
          userId: "user_1",
          workflowTemplateId: "wf_1",
          inputTokens: 500,
          outputTokens: 200,
          cost: new Prisma.Decimal(2.5),
          model: "claude-sonnet-4-20250514",
        }),
      });
    });

    it("uses select on update to get threshold fields in single round-trip", async () => {
      const updated = makeAgent({ costSpent: new Prisma.Decimal(2.5) });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(updated);
      vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);

      await service.recordUsage("agent_1", 2.5, defaultMetadata);

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            costSpent: true,
            costBudget: true,
            costWarningThreshold: true,
            costPauseThreshold: true,
            costWarningNotifiedAt: true,
          }),
        }),
      );
    });

    it("checks budget after recording and auto-pauses if exceeded", async () => {
      const exceeded = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10),
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(exceeded);
      vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
        persona: { name: "Scout", slackChannelId: "C123" },
      } as never);
      vi.mocked(mockLifecycle.transition).mockResolvedValue(exceeded);
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.recordUsage("agent_1", 10, defaultMetadata);

      expect(mockLifecycle.transition).toHaveBeenCalledWith(
        "agent_1",
        AgentState.PAUSED,
        "system",
      );
    });

    it("does not auto-pause when budget is not exceeded", async () => {
      const underBudget = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(5),
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(underBudget);
      vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);

      await service.recordUsage("agent_1", 5, defaultMetadata);

      expect(mockLifecycle.transition).not.toHaveBeenCalled();
    });
  });

  describe("checkBudget (configurable thresholds)", () => {
    it("returns 'ok' when below warning threshold", () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(100),
        costSpent: new Prisma.Decimal(74),
        costWarningThreshold: new Prisma.Decimal(75),
      });
      const status = service.checkBudget(agent);
      expect(status).toBe("ok");
    });

    it("returns 'warning' at exactly warning threshold", () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(100),
        costSpent: new Prisma.Decimal(75),
        costWarningThreshold: new Prisma.Decimal(75),
      });
      const status = service.checkBudget(agent);
      expect(status).toBe("warning");
    });

    it("returns 'exceeded' at pause threshold", () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(100),
        costSpent: new Prisma.Decimal(100),
        costPauseThreshold: new Prisma.Decimal(100),
      });
      const status = service.checkBudget(agent);
      expect(status).toBe("exceeded");
    });

    it("respects custom warning threshold", () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(100),
        costSpent: new Prisma.Decimal(50),
        costWarningThreshold: new Prisma.Decimal(50),
      });
      const status = service.checkBudget(agent);
      expect(status).toBe("warning");
    });

    it("respects custom pause threshold above 100%", () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(100),
        costSpent: new Prisma.Decimal(110),
        costPauseThreshold: new Prisma.Decimal(120),
      });
      const status = service.checkBudget(agent);
      expect(status).toBe("warning");
    });

    it("returns 'exceeded' when spent exceeds budget", () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(15),
      });
      const status = service.checkBudget(agent);
      expect(status).toBe("exceeded");
    });
  });

  describe("warning notification", () => {
    it("sends Slack warning when crossing warning threshold for the first time", async () => {
      const warning = makeAgent({
        costBudget: new Prisma.Decimal(100),
        costSpent: new Prisma.Decimal(76),
        costWarningThreshold: new Prisma.Decimal(75),
        costWarningNotifiedAt: null,
      });
      vi.mocked(mockPrisma.agentInstance.update)
        .mockResolvedValueOnce(warning)   // costSpent increment
        .mockResolvedValueOnce({} as never); // costWarningNotifiedAt update
      vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
        persona: { name: "Scout", slackChannelId: "C123" },
      } as never);
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.recordUsage("agent_1", 1.0, defaultMetadata);

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123",
          text: expect.stringContaining("Warning"),
        }),
      );
    });

    it("does NOT re-send Slack when already notified", async () => {
      const alreadyNotified = makeAgent({
        costBudget: new Prisma.Decimal(100),
        costSpent: new Prisma.Decimal(76),
        costWarningThreshold: new Prisma.Decimal(75),
        costWarningNotifiedAt: new Date("2026-02-20T00:00:00Z"),
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(alreadyNotified);
      vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);

      await service.recordUsage("agent_1", 1.0, defaultMetadata);

      expect(mockSlack.callTool).not.toHaveBeenCalled();
    });
  });

  describe("auto-pause with Slack notification", () => {
    it("sends Slack notification to persona channel when auto-pausing", async () => {
      const exceeded = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10),
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(exceeded);
      vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
        persona: { name: "Scout", slackChannelId: "C123" },
      } as never);
      vi.mocked(mockLifecycle.transition).mockResolvedValue(exceeded);
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.recordUsage("agent_1", 10, defaultMetadata);

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123",
          text: expect.stringContaining("budget exceeded"),
        }),
      );
    });

    it("does not fail if Slack adapter is not provided", async () => {
      const serviceNoSlack = new CostTrackingService(mockPrisma, mockLifecycle);
      const exceeded = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10),
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(exceeded);
      vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
        persona: { name: "Scout", slackChannelId: null },
      } as never);
      vi.mocked(mockLifecycle.transition).mockResolvedValue(exceeded);

      await expect(
        serviceNoSlack.recordUsage("agent_1", 10, defaultMetadata),
      ).resolves.not.toThrow();

      expect(mockLifecycle.transition).toHaveBeenCalled();
    });

    it("does not send Slack if persona has no slackChannelId", async () => {
      const exceeded = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10),
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(exceeded);
      vi.mocked(mockPrisma.costEvent.create).mockResolvedValue({} as never);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue({
        persona: { name: "Scout", slackChannelId: null },
      } as never);
      vi.mocked(mockLifecycle.transition).mockResolvedValue(exceeded);

      await service.recordUsage("agent_1", 10, defaultMetadata);

      expect(mockSlack.callTool).not.toHaveBeenCalled();
    });
  });

  describe("getAgentCosts", () => {
    it("returns cost breakdown for an agent", async () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(3),
      });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);

      const costs = await service.getAgentCosts("agent_1");

      expect(costs).toEqual({
        budget: new Prisma.Decimal(10),
        spent: new Prisma.Decimal(3),
        percentage: 30,
      });
    });

    it("returns 0% when nothing spent", async () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(0),
      });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);

      const costs = await service.getAgentCosts("agent_1");

      expect(costs).toEqual({
        budget: new Prisma.Decimal(10),
        spent: new Prisma.Decimal(0),
        percentage: 0,
      });
    });
  });

  describe("getTimeSeries", () => {
    it("returns daily cost buckets for a date range", async () => {
      const now = new Date("2026-02-21T00:00:00Z");
      const events = [
        { cost: new Prisma.Decimal(1.5), inputTokens: 500, outputTokens: 200, timestamp: now },
        { cost: new Prisma.Decimal(2.0), inputTokens: 600, outputTokens: 300, timestamp: now },
      ];
      vi.mocked(mockPrisma.costEvent.findMany).mockResolvedValue(events as never);

      const result = await service.getTimeSeries({ period: "day" });
      expect(result.series).toHaveLength(1);
      expect(result.series[0].cost).toBe(3.5);
      expect(result.total.cost).toBe(3.5);
    });

    it("filters by agentId when provided", async () => {
      vi.mocked(mockPrisma.costEvent.findMany).mockResolvedValue([]);

      await service.getTimeSeries({ period: "day", agentId: "agent_1" });

      expect(mockPrisma.costEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            agentInstanceId: "agent_1",
          }),
        }),
      );
    });

    it("scopes to owner when ownerUserId provided", async () => {
      vi.mocked(mockPrisma.costEvent.findMany).mockResolvedValue([]);

      await service.getTimeSeries({ period: "day" }, "user_1");

      expect(mockPrisma.costEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            agentInstance: { persona: { ownerUserId: "user_1" } },
          }),
        }),
      );
    });
  });

  describe("getAggregate", () => {
    it("returns total cost and token counts for a filter set", async () => {
      vi.mocked(mockPrisma.costEvent.aggregate).mockResolvedValue({
        _sum: { cost: new Prisma.Decimal(15.5), inputTokens: 5000, outputTokens: 2000 },
        _count: { _all: 25 },
      } as never);

      const result = await service.getAggregate({ period: "day" });
      expect(result.totalCost).toBe(15.5);
      expect(result.totalTokens).toBe(7000);
      expect(result.eventCount).toBe(25);
    });

    it("scopes to owner when ownerUserId provided", async () => {
      vi.mocked(mockPrisma.costEvent.aggregate).mockResolvedValue({
        _sum: { cost: new Prisma.Decimal(0), inputTokens: 0, outputTokens: 0 },
        _count: { _all: 0 },
      } as never);

      await service.getAggregate({ period: "day" }, "user_1");

      expect(mockPrisma.costEvent.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            agentInstance: { persona: { ownerUserId: "user_1" } },
          }),
        }),
      );
    });
  });

  describe("getUserCosts", () => {
    it("returns per-user cost rollup with agent counts", async () => {
      vi.mocked(mockPrisma.costEvent.groupBy).mockResolvedValue([
        { userId: "user_1", _sum: { cost: new Prisma.Decimal(5.0) }, _count: { _all: 10 } },
        { userId: "user_2", _sum: { cost: new Prisma.Decimal(3.0) }, _count: { _all: 7 } },
      ] as never);
      vi.mocked(mockPrisma.user.findMany).mockResolvedValue([
        { id: "user_1", name: "Alice" },
        { id: "user_2", name: "Bob" },
      ] as never);
      vi.mocked(mockPrisma.agentInstance.count)
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(2);

      const result = await service.getUserCosts();
      expect(result).toHaveLength(2);
      expect(result[0].userId).toBe("user_1");
      expect(result[0].totalCost).toBe(5.0);
      expect(result[0].name).toBe("Alice");
      expect(result[0].agentCount).toBe(3);
    });
  });

  describe("getTeamCosts", () => {
    it("returns per-user cost rollup with agent counts and team totals", async () => {
      vi.mocked(mockPrisma.costEvent.groupBy).mockResolvedValue([
        { userId: "user_1", _sum: { cost: new Prisma.Decimal(5.0) }, _count: { _all: 10 } },
        { userId: "user_2", _sum: { cost: new Prisma.Decimal(3.0) }, _count: { _all: 7 } },
      ] as never);
      vi.mocked(mockPrisma.user.findMany).mockResolvedValue([
        { id: "user_1", name: "Alice" },
        { id: "user_2", name: "Bob" },
      ] as never);
      vi.mocked(mockPrisma.agentInstance.count)
        .mockResolvedValueOnce(3)
        .mockResolvedValueOnce(2);
      vi.mocked(mockPrisma.costEvent.aggregate).mockResolvedValue({
        _sum: { cost: new Prisma.Decimal(8.0), inputTokens: 5000, outputTokens: 2000 },
        _count: { _all: 17 },
      } as never);

      const result = await service.getTeamCosts();
      expect(result.users).toHaveLength(2);
      expect(result.users[0].agentCount).toBe(3);
      expect(result.teamTotal.cost).toBe(8.0);
      expect(result.teamTotal.tokens).toBe(7000);
      expect(result.teamTotal.activeAgents).toBe(5);
    });
  });
});
