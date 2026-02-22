import { describe, it, expect, vi, beforeEach } from "vitest";
import { NotificationService } from "./notification-service";
import type { PrismaClient } from "@prisma/client";
import type { SlackAdapter } from "../integrations/slack/adapter";
import type { CredentialStore } from "../integrations/credential-store";

const mockSlack = {
  postMessage: vi.fn(),
  postThread: vi.fn(),
  healthCheck: vi.fn(),
} as unknown as SlackAdapter;

const mockCredentialStore = {
  retrieve: vi.fn(),
  decrypt: vi.fn((val: string) => `decrypted:${val}`),
} as unknown as CredentialStore;

const mockPrisma = {
  agentInstance: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  auditLog: {
    findMany: vi.fn(),
  },
  slackApp: {
    findUnique: vi.fn(),
  },
  chatConversation: {
    create: vi.fn(),
  },
  slackThreadMapping: {
    create: vi.fn(),
  },
} as unknown as PrismaClient;

describe("NotificationService", () => {
  let service: NotificationService;

  const agentWithPersona = {
    id: "agent_1",
    personaId: "persona_1",
    currentStage: "research",
    state: "RUNNING",
    slackThreadTs: null,
    persona: {
      id: "persona_1",
      name: "Test Persona",
      ownerUserId: "user_1",
      slackChannelId: "C123456",
      slackBotToken: "xoxb-test-token",
    },
  };

  const agentWithThread = {
    ...agentWithPersona,
    id: "agent_3",
    slackThreadTs: "1234567890.123456",
  };

  const agentWithoutChannel = {
    id: "agent_2",
    personaId: "persona_2",
    currentStage: "research",
    state: "RUNNING",
    slackThreadTs: null,
    persona: {
      id: "persona_2",
      name: "No Channel Persona",
      ownerUserId: "user_2",
      slackChannelId: null,
      slackBotToken: "xoxb-test-token",
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new NotificationService(mockPrisma, mockSlack, mockCredentialStore);
    vi.mocked(mockCredentialStore.retrieve).mockResolvedValue({
      botToken: "xoxb-test-token",
    });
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

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postThread).mockResolvedValue({});

      await service.sendStageCompletion(
        "agent_3",
        "research",
        "Completed research phase",
      );

      expect(mockSlack.postThread).toHaveBeenCalledWith(
        "C123456",
        "1234567890.123456",
        expect.stringContaining("research"),
        expect.arrayContaining([
          expect.objectContaining({ type: "section" }),
        ]),
      );
      expect(mockSlack.postMessage).not.toHaveBeenCalled();
    });

    it("skips notification when persona has no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendStageCompletion("agent_2", "research", "summary");

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
      expect(mockSlack.postThread).not.toHaveBeenCalled();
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

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postThread).mockResolvedValue({});
      vi.mocked(mockPrisma.auditLog.findMany).mockResolvedValue([]);

      await service.sendDailyDigest("agent_3");

      expect(mockSlack.postThread).toHaveBeenCalledWith(
        "C123456",
        "1234567890.123456",
        expect.stringContaining("Daily Digest"),
        expect.arrayContaining([
          expect.objectContaining({ type: "section" }),
        ]),
      );
      expect(mockSlack.postMessage).not.toHaveBeenCalled();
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

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postThread).mockResolvedValue({});

      await service.sendMetricAlert("agent_3", "cost_spent", 8.0, 8.5);

      expect(mockSlack.postThread).toHaveBeenCalledWith(
        "C123456",
        "1234567890.123456",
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

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postThread).mockResolvedValue({});

      await service.sendWorkflowCompletion("agent_3", { outcome: "SUCCESS" });

      expect(mockSlack.postThread).toHaveBeenCalledWith(
        "C123456",
        "1234567890.123456",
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

  describe("initializeThread", () => {
    it("posts parent message and updates DB with thread ts", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({
        ts: "1234567890.123456",
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({} as never);

      await service.initializeThread("agent_1");

      expect(mockSlack.postMessage).toHaveBeenCalledWith(
        "C123456",
        expect.stringContaining("Campaign Started"),
        expect.arrayContaining([
          expect.objectContaining({ type: "section" }),
        ]),
      );
      expect(mockPrisma.agentInstance.update).toHaveBeenCalledWith({
        where: { id: "agent_1" },
        data: { slackThreadTs: "1234567890.123456" },
      });
    });

    it("skips when no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.initializeThread("agent_2");

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
      expect(mockPrisma.agentInstance.update).not.toHaveBeenCalled();
    });

    it("skips when agent already has slackThreadTs", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );

      await service.initializeThread("agent_3");

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
      expect(mockPrisma.agentInstance.update).not.toHaveBeenCalled();
    });

    it("skips DB update when postMessage returns no ts", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.initializeThread("agent_1");

      expect(mockSlack.postMessage).toHaveBeenCalled();
      expect(mockPrisma.agentInstance.update).not.toHaveBeenCalled();
    });
  });

  describe("credential store integration", () => {
    it("initializes Slack via credential store using ownerUserId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.sendStageCompletion("agent_1", "research", "summary");

      expect(mockCredentialStore.retrieve).toHaveBeenCalledWith(
        "user_1",
        "slack",
      );
    });

    it("falls back to legacy bot token when credential store fails", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockCredentialStore.retrieve).mockRejectedValue(
        new Error("No credentials found"),
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.sendStageCompletion("agent_1", "research", "summary");

      expect(mockSlack.healthCheck).toHaveBeenCalledWith({
        botToken: "xoxb-test-token",
      });
      expect(mockSlack.postMessage).toHaveBeenCalled();
    });

    it("works without credential store (optional param)", async () => {
      const serviceNoCredStore = new NotificationService(
        mockPrisma,
        mockSlack,
      );
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await serviceNoCredStore.sendStageCompletion(
        "agent_1",
        "research",
        "summary",
      );

      expect(mockCredentialStore.retrieve).not.toHaveBeenCalled();
      expect(mockSlack.healthCheck).toHaveBeenCalledWith({
        botToken: "xoxb-test-token",
      });
      expect(mockSlack.postMessage).toHaveBeenCalled();
    });
  });

  describe("agent not found", () => {
    it("skips notification when agent instance not found", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(null);

      await service.sendStageCompletion("nonexistent", "research", "summary");

      expect(mockSlack.postMessage).not.toHaveBeenCalled();
    });
  });

  describe("SlackApp bot token priority", () => {
    it("uses SlackApp.botToken when available (Priority 1)", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked((mockPrisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValue({
        id: "sa-1",
        personaId: "persona_1",
        status: "ACTIVE",
        botToken: "encrypted-bot-token",
        channelId: "C_APP_CHANNEL",
      });
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.sendStageCompletion("agent_1", "research", "Done");

      // Should have called healthCheck with decrypted SlackApp bot token
      expect(mockSlack.healthCheck).toHaveBeenCalledWith({
        botToken: "decrypted:encrypted-bot-token",
      });
      // Should NOT have tried credential store
      expect(mockCredentialStore.retrieve).not.toHaveBeenCalled();
    });

    it("falls back to CredentialStore when no SlackApp exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked((mockPrisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValue(null);
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.sendStageCompletion("agent_1", "research", "Done");

      expect(mockCredentialStore.retrieve).toHaveBeenCalledWith("user_1", "slack");
    });

    it("falls back to CredentialStore when SlackApp is not ACTIVE", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked((mockPrisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValue({
        id: "sa-1",
        personaId: "persona_1",
        status: "PENDING_INSTALL",
        botToken: "encrypted-bot-token",
        channelId: null,
      });
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({});

      await service.sendStageCompletion("agent_1", "research", "Done");

      expect(mockCredentialStore.retrieve).toHaveBeenCalledWith("user_1", "slack");
    });
  });

  describe("initializeThread with SlackThreadMapping", () => {
    it("creates SlackThreadMapping when SlackApp exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked((mockPrisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValue({
        id: "sa-1",
        personaId: "persona_1",
        status: "ACTIVE",
        botToken: "encrypted-bot-token",
        channelId: "C_APP_CHANNEL",
      });
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({
        ts: "1234567890.000001",
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({} as never);
      vi.mocked((mockPrisma as unknown as { chatConversation: { create: ReturnType<typeof vi.fn> } }).chatConversation.create).mockResolvedValue({
        id: "conv-1",
      });
      vi.mocked((mockPrisma as unknown as { slackThreadMapping: { create: ReturnType<typeof vi.fn> } }).slackThreadMapping.create).mockResolvedValue({});

      await service.initializeThread("agent_1");

      // Should have created a ChatConversation
      expect((mockPrisma as unknown as { chatConversation: { create: ReturnType<typeof vi.fn> } }).chatConversation.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          personaId: "persona_1",
          agentInstanceId: "agent_1",
          userId: "user_1",
          title: "Campaign: Test Persona",
        }),
      });

      // Should have created a SlackThreadMapping
      expect((mockPrisma as unknown as { slackThreadMapping: { create: ReturnType<typeof vi.fn> } }).slackThreadMapping.create).toHaveBeenCalledWith({
        data: {
          slackAppId: "sa-1",
          threadTs: "1234567890.000001",
          channelId: "C_APP_CHANNEL",
          conversationId: "conv-1",
          agentInstanceId: "agent_1",
        },
      });
    });

    it("does not create SlackThreadMapping when no SlackApp exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked((mockPrisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValue(null);
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({
        ts: "1234567890.000001",
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({} as never);

      await service.initializeThread("agent_1");

      expect((mockPrisma as unknown as { slackThreadMapping: { create: ReturnType<typeof vi.fn> } }).slackThreadMapping.create).not.toHaveBeenCalled();
    });

    it("does not create SlackThreadMapping when SlackApp has no channelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked((mockPrisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValue({
        id: "sa-1",
        personaId: "persona_1",
        status: "ACTIVE",
        botToken: "encrypted-bot-token",
        channelId: null,
      });
      vi.mocked(mockSlack.healthCheck).mockResolvedValue(true);
      vi.mocked(mockSlack.postMessage).mockResolvedValue({
        ts: "1234567890.000001",
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({} as never);

      await service.initializeThread("agent_1");

      expect((mockPrisma as unknown as { slackThreadMapping: { create: ReturnType<typeof vi.fn> } }).slackThreadMapping.create).not.toHaveBeenCalled();
    });
  });
});
