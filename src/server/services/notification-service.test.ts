import { describe, it, expect, vi, beforeEach } from "vitest";
import { NotificationService } from "./notification-service";
import type { PrismaClient } from "@prisma/client";
import type { SlackAdapter } from "../integrations/slack/adapter";

const mockSlack = {
  postMessage: vi.fn(),
  healthCheck: vi.fn(),
} as unknown as SlackAdapter;

const mockPrisma = {
  agentInstance: {
    findUnique: vi.fn(),
  },
  auditLog: {
    findMany: vi.fn(),
  },
} as unknown as PrismaClient;

describe("NotificationService", () => {
  let service: NotificationService;

  const agentWithPersona = {
    id: "agent_1",
    personaId: "persona_1",
    currentStage: "research",
    state: "RUNNING",
    persona: {
      id: "persona_1",
      name: "Test Persona",
      slackChannelId: "C123456",
      slackBotToken: "xoxb-test-token",
    },
  };

  const agentWithoutChannel = {
    id: "agent_2",
    personaId: "persona_2",
    currentStage: "research",
    state: "RUNNING",
    persona: {
      id: "persona_2",
      name: "No Channel Persona",
      slackChannelId: null,
      slackBotToken: "xoxb-test-token",
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new NotificationService(mockPrisma, mockSlack);
  });

  describe("sendStageCompletion", () => {
    it("posts stage completion to the persona's Slack channel", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.sendStageCompletion(
        "agent_1",
        "research",
        "Completed research phase with 5 findings",
      );

      expect(mockSlack.postMessage).toHaveBeenCalledWith(
        "C123456",
        expect.stringContaining("research"),
        expect.arrayContaining([
          expect.objectContaining({ type: "section" }),
        ]),
      );
    });

    it("skips notification when persona has no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendStageCompletion("agent_2", "research", "summary");

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
    });

    it("catches errors and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockRejectedValue(
        new Error("Slack API error"),
      );

      await expect(
        service.sendStageCompletion("agent_1", "research", "summary"),
      ).resolves.toBeUndefined();
    });

    it("catches errors from prisma lookup and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockRejectedValue(
        new Error("DB error"),
      );

      await expect(
        service.sendStageCompletion("agent_1", "research", "summary"),
      ).resolves.toBeUndefined();
    });
  });

  describe("sendDailyDigest", () => {
    it("queries audit logs for the last 24 hours and posts digest", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});
      vi.mocked(mockPrisma.auditLog.findMany).mockResolvedValue([
        {
          id: "log_1",
          timestamp: new Date(),
          actorType: "AGENT",
          actorId: "agent_1",
          action: "STAGE_TRANSITION",
          resourceType: "AgentInstance",
          resourceId: "agent_1",
          details: { from: "research", to: "analysis" },
          outcome: "SUCCESS",
          agentInstanceId: "agent_1",
        },
        {
          id: "log_2",
          timestamp: new Date(),
          actorType: "AGENT",
          actorId: "agent_1",
          action: "TOOL_CALL",
          resourceType: "AgentInstance",
          resourceId: "agent_1",
          details: { tool: "search" },
          outcome: "SUCCESS",
          agentInstanceId: "agent_1",
        },
      ] as never);

      await service.sendDailyDigest("agent_1");

      expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            agentInstanceId: "agent_1",
            timestamp: expect.objectContaining({ gte: expect.any(Date) }),
          }),
        }),
      );
      expect(mockSlack.postMessage).toHaveBeenCalledWith(
        "C123456",
        expect.stringContaining("Daily Digest"),
        expect.arrayContaining([
          expect.objectContaining({ type: "section" }),
        ]),
      );
    });

    it("posts digest with no activity message when no logs found", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});
      vi.mocked(mockPrisma.auditLog.findMany).mockResolvedValue([]);

      await service.sendDailyDigest("agent_1");

      expect(mockSlack.postMessage).toHaveBeenCalledWith(
        "C123456",
        expect.stringContaining("Daily Digest"),
        expect.arrayContaining([
          expect.objectContaining({ type: "section" }),
        ]),
      );
    });

    it("skips notification when persona has no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendDailyDigest("agent_2");

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
    });

    it("catches errors and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockRejectedValue(
        new Error("DB error"),
      );

      await expect(
        service.sendDailyDigest("agent_1"),
      ).resolves.toBeUndefined();
    });
  });

  describe("sendMetricAlert", () => {
    it("posts a metric alert with threshold and actual values", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.sendMetricAlert("agent_1", "cost_spent", 8.0, 8.5);

      expect(mockSlack.postMessage).toHaveBeenCalledWith(
        "C123456",
        expect.stringContaining("cost_spent"),
        expect.arrayContaining([
          expect.objectContaining({ type: "section" }),
        ]),
      );
    });

    it("includes threshold and actual in the message blocks", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.sendMetricAlert("agent_1", "error_rate", 0.05, 0.12);

      const blocks = vi.mocked(mockSlack.postMessage).mock.calls[0][2];
      const blockTexts = JSON.stringify(blocks);
      expect(blockTexts).toContain("error_rate");
      expect(blockTexts).toContain("0.05");
      expect(blockTexts).toContain("0.12");
    });

    it("skips notification when persona has no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendMetricAlert("agent_2", "cost_spent", 8.0, 8.5);

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
    });

    it("catches errors and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockRejectedValue(
        new Error("Slack API error"),
      );

      await expect(
        service.sendMetricAlert("agent_1", "cost_spent", 8.0, 8.5),
      ).resolves.toBeUndefined();
    });
  });

  describe("sendWorkflowCompletion", () => {
    it("posts workflow completion report with results", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      const results = {
        stagesCompleted: 5,
        totalDuration: "2h 30m",
        outcome: "SUCCESS",
      };

      await service.sendWorkflowCompletion("agent_1", results);

      expect(mockSlack.postMessage).toHaveBeenCalledWith(
        "C123456",
        expect.stringContaining("Workflow"),
        expect.arrayContaining([
          expect.objectContaining({ type: "section" }),
        ]),
      );
    });

    it("includes result details in message blocks", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      const results = {
        stagesCompleted: 3,
        outcome: "FAILED",
        error: "Budget exceeded",
      };

      await service.sendWorkflowCompletion("agent_1", results);

      const blocks = vi.mocked(mockSlack.postMessage).mock.calls[0][2];
      const blockTexts = JSON.stringify(blocks);
      expect(blockTexts).toContain("FAILED");
    });

    it("skips notification when persona has no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendWorkflowCompletion("agent_2", { outcome: "SUCCESS" });

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
    });

    it("catches errors and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockRejectedValue(
        new Error("DB error"),
      );

      await expect(
        service.sendWorkflowCompletion("agent_1", { outcome: "SUCCESS" }),
      ).resolves.toBeUndefined();
    });
  });

  describe("agent not found", () => {
    it("skips notification when agent instance not found", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(null);

      await service.sendStageCompletion("nonexistent", "research", "summary");

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
    });
  });
});
