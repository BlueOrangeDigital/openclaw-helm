import { describe, it, expect, vi, beforeEach } from "vitest";
import { CostTrackingService } from "./cost-tracking";
import type { PrismaClient, AgentInstance } from "@prisma/client";
import { AgentState, Prisma } from "@prisma/client";
import type { AgentLifecycleService } from "./agent-lifecycle";
import type { SlackAdapter } from "../integrations/slack/adapter";

const mockPrisma = {
  agentInstance: {
    findUniqueOrThrow: vi.fn(),
    update: vi.fn(),
  },
} as unknown as PrismaClient;

const mockLifecycle = {
  transition: vi.fn(),
} as unknown as AgentLifecycleService;

const mockSlack = {
  postMessage: vi.fn(),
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
  pollingIntervalMin: 30,
  lastActivityAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe("CostTrackingService", () => {
  let service: CostTrackingService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CostTrackingService(mockPrisma, mockLifecycle, mockSlack);
  });

  describe("recordUsage", () => {
    it("atomically increments costSpent using Prisma increment", async () => {
      const updated = makeAgent({ costSpent: new Prisma.Decimal(2.5) });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(updated);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(updated);

      await service.recordUsage("agent_1", 1000, 2.5);

      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: {
          costSpent: { increment: new Prisma.Decimal(2.5) },
        },
      });
    });

    it("checks budget after recording and auto-pauses if exceeded", async () => {
      const exceeded = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10),
        personaId: "persona_1",
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(exceeded);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow)
        .mockResolvedValueOnce(exceeded)  // for checkBudget after record
        .mockResolvedValueOnce({          // for auto-pause persona lookup
          ...exceeded,
          persona: { slackChannelId: "C123" },
        } as never);
      vi.mocked(mockLifecycle.transition).mockResolvedValue(exceeded);

      await service.recordUsage("agent_1", 5000, 10);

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
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(underBudget);

      await service.recordUsage("agent_1", 1000, 5);

      expect(mockLifecycle.transition).not.toHaveBeenCalled();
    });
  });

  describe("checkBudget", () => {
    it("returns 'ok' when spent is under 75% of budget", async () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(7),
      });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);

      const status = await service.checkBudget("agent_1");
      expect(status).toBe("ok");
    });

    it("returns 'warning' when spent is between 75% and 99%", async () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(7.5),
      });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);

      const status = await service.checkBudget("agent_1");
      expect(status).toBe("warning");
    });

    it("returns 'warning' at exactly 75%", async () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(100),
        costSpent: new Prisma.Decimal(75),
      });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);

      const status = await service.checkBudget("agent_1");
      expect(status).toBe("warning");
    });

    it("returns 'exceeded' when spent equals budget", async () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10),
      });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);

      const status = await service.checkBudget("agent_1");
      expect(status).toBe("exceeded");
    });

    it("returns 'exceeded' when spent exceeds budget", async () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(15),
      });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);

      const status = await service.checkBudget("agent_1");
      expect(status).toBe("exceeded");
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

    it("returns percentage over 100 when exceeded", async () => {
      const agent = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(15),
      });
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(agent);

      const costs = await service.getAgentCosts("agent_1");

      expect(costs).toEqual({
        budget: new Prisma.Decimal(10),
        spent: new Prisma.Decimal(15),
        percentage: 150,
      });
    });
  });

  describe("auto-pause with Slack notification", () => {
    it("sends Slack notification to persona channel when auto-pausing", async () => {
      const exceeded = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10),
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(exceeded);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow)
        .mockResolvedValueOnce(exceeded)  // for checkBudget
        .mockResolvedValueOnce({          // for persona lookup (include)
          ...exceeded,
          persona: { slackChannelId: "C123" },
        } as never);
      vi.mocked(mockLifecycle.transition).mockResolvedValue(exceeded);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.recordUsage("agent_1", 5000, 10);

      expect(mockSlack.postMessage).toHaveBeenCalledWith(
        "C123",
        expect.stringContaining("budget"),
      );
    });

    it("does not fail if Slack adapter is not provided", async () => {
      const serviceNoSlack = new CostTrackingService(mockPrisma, mockLifecycle);
      const exceeded = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10),
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(exceeded);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow).mockResolvedValue(exceeded);
      vi.mocked(mockLifecycle.transition).mockResolvedValue(exceeded);

      await expect(
        serviceNoSlack.recordUsage("agent_1", 5000, 10),
      ).resolves.not.toThrow();

      expect(mockLifecycle.transition).toHaveBeenCalled();
    });

    it("does not send Slack if persona has no slackChannelId", async () => {
      const exceeded = makeAgent({
        costBudget: new Prisma.Decimal(10),
        costSpent: new Prisma.Decimal(10),
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue(exceeded);
      vi.mocked(mockPrisma.agentInstance.findUniqueOrThrow)
        .mockResolvedValueOnce(exceeded)
        .mockResolvedValueOnce({
          ...exceeded,
          persona: { slackChannelId: null },
        } as never);
      vi.mocked(mockLifecycle.transition).mockResolvedValue(exceeded);

      await service.recordUsage("agent_1", 5000, 10);

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
    });
  });
});
