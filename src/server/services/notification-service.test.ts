import { describe, it, expect, vi, beforeEach } from "vitest";
import { NotificationService } from "./notification-service";
import type { PrismaClient } from "@prisma/client";
import type { SlackAdapter } from "../integrations/slack/adapter";
import type { CredentialStore } from "../integrations/credential-store";

const mockSlack = {
  callTool: vi.fn(),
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
  approvalRequest: {
    update: vi.fn(),
  },
  user: {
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
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendStageCompletion(
        "agent_1",
        "research",
        "Completed research phase with 5 findings",
      );

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123456",
          text: expect.stringContaining("research"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendStageCompletion(
        "agent_3",
        "research",
        "Completed research phase",
      );

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postThread",
        expect.objectContaining({
          channel: "C123456",
          threadTs: "1234567890.123456",
          text: expect.stringContaining("research"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it("skips notification when persona has no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendStageCompletion("agent_2", "research", "summary");

      expect(mockSlack.callTool).not.toHaveBeenCalled();
    });

    it("catches errors and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockRejectedValue(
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
      vi.mocked(mockSlack.callTool).mockResolvedValue({});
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
      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123456",
          text: expect.stringContaining("Daily Digest"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});
      vi.mocked(mockPrisma.auditLog.findMany).mockResolvedValue([]);

      await service.sendDailyDigest("agent_3");

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postThread",
        expect.objectContaining({
          channel: "C123456",
          threadTs: "1234567890.123456",
          text: expect.stringContaining("Daily Digest"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it("posts digest with no activity message when no logs found", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});
      vi.mocked(mockPrisma.auditLog.findMany).mockResolvedValue([]);

      await service.sendDailyDigest("agent_1");

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123456",
          text: expect.stringContaining("Daily Digest"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it("skips notification when persona has no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendDailyDigest("agent_2");

      expect(mockSlack.callTool).not.toHaveBeenCalled();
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
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendMetricAlert("agent_1", "cost_spent", 8.0, 8.5);

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123456",
          text: expect.stringContaining("cost_spent"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendMetricAlert("agent_3", "cost_spent", 8.0, 8.5);

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postThread",
        expect.objectContaining({
          channel: "C123456",
          threadTs: "1234567890.123456",
          text: expect.stringContaining("cost_spent"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it("includes threshold and actual in the message blocks", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendMetricAlert("agent_1", "error_rate", 0.05, 0.12);

      // callTool args: [toolName, params, credentials]
      const params = vi.mocked(mockSlack.callTool).mock.calls[0][1];
      const blockTexts = JSON.stringify(params);
      expect(blockTexts).toContain("error_rate");
      expect(blockTexts).toContain("0.05");
      expect(blockTexts).toContain("0.12");
    });

    it("skips notification when persona has no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendMetricAlert("agent_2", "cost_spent", 8.0, 8.5);

      expect(mockSlack.callTool).not.toHaveBeenCalled();
    });

    it("catches errors and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockRejectedValue(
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
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      const results = {
        stagesCompleted: 5,
        totalDuration: "2h 30m",
        outcome: "SUCCESS",
      };

      await service.sendWorkflowCompletion("agent_1", results);

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123456",
          text: expect.stringContaining("Workflow"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendWorkflowCompletion("agent_3", { outcome: "SUCCESS" });

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postThread",
        expect.objectContaining({
          channel: "C123456",
          threadTs: "1234567890.123456",
          text: expect.stringContaining("Workflow"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
      );
    });

    it("includes result details in message blocks", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      const results = {
        stagesCompleted: 3,
        outcome: "FAILED",
        error: "Budget exceeded",
      };

      await service.sendWorkflowCompletion("agent_1", results);

      // callTool args: [toolName, params, credentials]
      const params = vi.mocked(mockSlack.callTool).mock.calls[0][1];
      const blockTexts = JSON.stringify(params);
      expect(blockTexts).toContain("FAILED");
    });

    it("skips notification when persona has no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendWorkflowCompletion("agent_2", { outcome: "SUCCESS" });

      expect(mockSlack.callTool).not.toHaveBeenCalled();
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
      vi.mocked(mockSlack.callTool).mockResolvedValue({
        ts: "1234567890.123456",
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({} as never);

      await service.initializeThread("agent_1");

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123456",
          text: expect.stringContaining("Campaign Started"),
          blocks: expect.arrayContaining([
            expect.objectContaining({ type: "section" }),
          ]),
        }),
        expect.any(Object),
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

      expect(mockSlack.callTool).not.toHaveBeenCalled();
      expect(mockPrisma.agentInstance.update).not.toHaveBeenCalled();
    });

    it("skips when agent already has slackThreadTs", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );

      await service.initializeThread("agent_3");

      expect(mockSlack.callTool).not.toHaveBeenCalled();
      expect(mockPrisma.agentInstance.update).not.toHaveBeenCalled();
    });

    it("skips DB update when postMessage returns no ts", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.initializeThread("agent_1");

      expect(mockSlack.callTool).toHaveBeenCalled();
      expect(mockPrisma.agentInstance.update).not.toHaveBeenCalled();
    });
  });

  describe("credential store integration", () => {
    it("initializes Slack via credential store using ownerUserId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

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
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendStageCompletion("agent_1", "research", "summary");

      // Should have called callTool with legacy bot token as credentials
      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.any(Object),
        { botToken: "xoxb-test-token" },
      );
    });

    it("works without credential store (optional param)", async () => {
      const serviceNoCredStore = new NotificationService(
        mockPrisma,
        mockSlack,
      );
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await serviceNoCredStore.sendStageCompletion(
        "agent_1",
        "research",
        "summary",
      );

      expect(mockCredentialStore.retrieve).not.toHaveBeenCalled();
      // Should have called callTool with legacy bot token as credentials
      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.any(Object),
        { botToken: "xoxb-test-token" },
      );
    });
  });

  describe("agent not found", () => {
    it("skips notification when agent instance not found", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(null);

      await service.sendStageCompletion("nonexistent", "research", "summary");

      expect(mockSlack.callTool).not.toHaveBeenCalled();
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
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendStageCompletion("agent_1", "research", "Done");

      // Should have called callTool with decrypted SlackApp bot token as credentials
      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.any(Object),
        { botToken: "decrypted:encrypted-bot-token" },
      );
      // Should NOT have tried credential store
      expect(mockCredentialStore.retrieve).not.toHaveBeenCalled();
    });

    it("falls back to CredentialStore when no SlackApp exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked((mockPrisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValue(null);
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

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
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendStageCompletion("agent_1", "research", "Done");

      expect(mockCredentialStore.retrieve).toHaveBeenCalledWith("user_1", "slack");
    });
  });

  describe("sendApprovalRequest", () => {
    it("posts approval request to agent's Slack channel", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({ ts: "msg-ts-1" });
      vi.mocked((mockPrisma as unknown as { approvalRequest: { update: ReturnType<typeof vi.fn> } }).approvalRequest.update).mockResolvedValue({});

      await service.sendApprovalRequest(
        "agent_1",
        "apr_1",
        "review",
        "Please review the outreach plan",
      );

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123456",
          text: expect.stringContaining("review"),
        }),
        expect.any(Object),
      );
    });

    it("stores slackMessageTs on the approval record", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({ ts: "msg-ts-1" });
      vi.mocked((mockPrisma as unknown as { approvalRequest: { update: ReturnType<typeof vi.fn> } }).approvalRequest.update).mockResolvedValue({});

      await service.sendApprovalRequest(
        "agent_1",
        "apr_1",
        "review",
        "Please review",
      );

      expect((mockPrisma as unknown as { approvalRequest: { update: ReturnType<typeof vi.fn> } }).approvalRequest.update).toHaveBeenCalledWith({
        where: { id: "apr_1" },
        data: {
          slackMessageTs: "msg-ts-1",
          slackChannelId: "C123456",
        },
      });
    });

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({ ts: "msg-ts-2" });
      vi.mocked((mockPrisma as unknown as { approvalRequest: { update: ReturnType<typeof vi.fn> } }).approvalRequest.update).mockResolvedValue({});

      await service.sendApprovalRequest(
        "agent_3",
        "apr_1",
        "review",
        "Please review",
      );

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postThread",
        expect.objectContaining({
          channel: "C123456",
          threadTs: "1234567890.123456",
        }),
        expect.any(Object),
      );
    });

    it("skips when no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendApprovalRequest("agent_2", "apr_1", "review", "desc");

      expect(mockSlack.callTool).not.toHaveBeenCalled();
    });

    it("catches errors and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockRejectedValue(
        new Error("DB error"),
      );

      await expect(
        service.sendApprovalRequest("agent_1", "apr_1", "review", "desc"),
      ).resolves.toBeUndefined();
    });
  });

  describe("sendApprovalReminder", () => {
    it("posts a reminder to the agent's Slack channel", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendApprovalReminder("agent_1", "apr_1", "review", 1);

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123456",
          text: expect.stringContaining("reminder #1"),
        }),
        expect.any(Object),
      );
    });

    it("includes the attempt number in the message", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendApprovalReminder("agent_1", "apr_1", "review", 2);

      const params = vi.mocked(mockSlack.callTool).mock.calls[0][1];
      expect(JSON.stringify(params)).toContain("reminder #2");
    });

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});

      await service.sendApprovalReminder("agent_3", "apr_1", "review", 1);

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postThread",
        expect.objectContaining({
          channel: "C123456",
          threadTs: "1234567890.123456",
        }),
        expect.any(Object),
      );
    });

    it("skips when no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendApprovalReminder("agent_2", "apr_1", "review", 1);

      expect(mockSlack.callTool).not.toHaveBeenCalled();
    });

    it("catches errors and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockRejectedValue(
        new Error("DB error"),
      );

      await expect(
        service.sendApprovalReminder("agent_1", "apr_1", "review", 1),
      ).resolves.toBeUndefined();
    });
  });

  describe("sendApprovalEscalated", () => {
    it("posts escalation message to agent thread", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});
      vi.mocked((mockPrisma as unknown as { user: { findMany: ReturnType<typeof vi.fn> } }).user.findMany).mockResolvedValue([]);

      await service.sendApprovalEscalated("agent_1", "apr_1", "review");

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postMessage",
        expect.objectContaining({
          channel: "C123456",
          text: expect.stringContaining("escalated"),
        }),
        expect.any(Object),
      );
    });

    it("notifies admin users", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});
      vi.mocked((mockPrisma as unknown as { user: { findMany: ReturnType<typeof vi.fn> } }).user.findMany).mockResolvedValue([
        { id: "admin_1", name: "Admin User", email: "admin@test.com", role: "ADMIN" },
      ]);

      await service.sendApprovalEscalated("agent_1", "apr_1", "review");

      // First call: agent thread notification, second call: admin notification
      expect(mockSlack.callTool).toHaveBeenCalledTimes(2);
      const secondCall = vi.mocked(mockSlack.callTool).mock.calls[1];
      expect(JSON.stringify(secondCall[1])).toContain("Admin Escalation");
    });

    it("posts as thread reply when slackThreadTs exists", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithThread as never,
      );
      vi.mocked(mockSlack.callTool).mockResolvedValue({});
      vi.mocked((mockPrisma as unknown as { user: { findMany: ReturnType<typeof vi.fn> } }).user.findMany).mockResolvedValue([]);

      await service.sendApprovalEscalated("agent_3", "apr_1", "review");

      expect(mockSlack.callTool).toHaveBeenCalledWith(
        "postThread",
        expect.objectContaining({
          channel: "C123456",
          threadTs: "1234567890.123456",
        }),
        expect.any(Object),
      );
    });

    it("skips when no slackChannelId", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithoutChannel as never,
      );

      await service.sendApprovalEscalated("agent_2", "apr_1", "review");

      expect(mockSlack.callTool).not.toHaveBeenCalled();
    });

    it("catches errors and does not throw", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockRejectedValue(
        new Error("DB error"),
      );

      await expect(
        service.sendApprovalEscalated("agent_1", "apr_1", "review"),
      ).resolves.toBeUndefined();
    });

    it("continues notifying other admins if one notification fails", async () => {
      vi.mocked(mockPrisma.agentInstance.findUnique).mockResolvedValue(
        agentWithPersona as never,
      );
      vi.mocked((mockPrisma as unknown as { user: { findMany: ReturnType<typeof vi.fn> } }).user.findMany).mockResolvedValue([
        { id: "admin_1", name: "Admin 1", email: "admin1@test.com", role: "ADMIN" },
        { id: "admin_2", name: "Admin 2", email: "admin2@test.com", role: "ADMIN" },
      ]);

      // First call (agent thread) succeeds, second (admin_1) fails, third (admin_2) succeeds
      vi.mocked(mockSlack.callTool)
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(new Error("Failed"))
        .mockResolvedValueOnce({});

      await service.sendApprovalEscalated("agent_1", "apr_1", "review");

      expect(mockSlack.callTool).toHaveBeenCalledTimes(3);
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
      vi.mocked(mockSlack.callTool).mockResolvedValue({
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
      vi.mocked(mockSlack.callTool).mockResolvedValue({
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
      vi.mocked(mockSlack.callTool).mockResolvedValue({
        ts: "1234567890.000001",
      });
      vi.mocked(mockPrisma.agentInstance.update).mockResolvedValue({} as never);

      await service.initializeThread("agent_1");

      expect((mockPrisma as unknown as { slackThreadMapping: { create: ReturnType<typeof vi.fn> } }).slackThreadMapping.create).not.toHaveBeenCalled();
    });
  });
});
