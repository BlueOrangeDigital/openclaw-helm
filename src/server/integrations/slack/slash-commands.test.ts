import { describe, it, expect, beforeEach, vi } from "vitest";
import { SlashCommandHandler, SlackCommandResponse } from "./slash-commands";
import type { AgentLifecycleService } from "../../services/agent-lifecycle";
import type { PrismaClient, AgentInstance } from "@prisma/client";
import { AgentState, Prisma, UserRole } from "@prisma/client";

const mockUser = {
  id: "user_1",
  email: "admin@example.com",
  name: "Admin User",
  role: UserRole.ADMIN,
  googleSsoId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockOwnerUser = {
  ...mockUser,
  id: "user_2",
  email: "owner@example.com",
  role: UserRole.OWNER,
};

const mockViewerUser = {
  ...mockUser,
  id: "user_3",
  email: "viewer@example.com",
  role: UserRole.VIEWER,
};

const mockAgent: AgentInstance = {
  id: "agent_1",
  personaId: "persona_1",
  workflowTemplateId: "wf_1",
  workflowVersion: 1,
  state: AgentState.RUNNING,
  currentStage: "research",
  stageContext: {},
  costBudget: new Prisma.Decimal(10),
  costSpent: new Prisma.Decimal(2.5),
  costWarningThreshold: new Prisma.Decimal(75),
  costPauseThreshold: new Prisma.Decimal(100),
  costWarningNotifiedAt: null,
  pollingIntervalMin: 30,
  lastActivityAt: new Date("2026-02-21T10:00:00Z"),
  slackThreadTs: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockPausedAgent: AgentInstance = {
  ...mockAgent,
  id: "agent_2",
  state: AgentState.PAUSED,
};

const mockTransition = vi.fn();
const mockLifecycleService = {
  transition: mockTransition,
} as unknown as AgentLifecycleService;

const mockFindUnique = vi.fn();
const mockFindFirst = vi.fn();
const mockFindMany = vi.fn();

const mockPrisma = {
  user: {
    findUnique: mockFindUnique,
    findFirst: mockFindFirst,
  },
  agentInstance: {
    findUnique: vi.fn(),
    findMany: mockFindMany,
  },
} as unknown as PrismaClient;

describe("SlashCommandHandler", () => {
  let handler: SlashCommandHandler;

  beforeEach(() => {
    vi.clearAllMocks();
    handler = new SlashCommandHandler(mockPrisma, mockLifecycleService);
  });

  describe("lookupUser", () => {
    it("maps Slack email to platform user", async () => {
      mockFindUnique.mockResolvedValue(mockUser);

      const user = await handler.lookupUser("admin@example.com");
      expect(user).toEqual(mockUser);
      expect(mockFindUnique).toHaveBeenCalledWith({
        where: { email: "admin@example.com" },
      });
    });

    it("returns null when no user found", async () => {
      mockFindUnique.mockResolvedValue(null);

      const user = await handler.lookupUser("unknown@example.com");
      expect(user).toBeNull();
    });
  });

  describe("handleCommand", () => {
    it("routes pause command correctly", async () => {
      mockFindUnique.mockResolvedValue(mockUser);
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(mockAgent);
      mockTransition.mockResolvedValue({ ...mockAgent, state: AgentState.PAUSED });

      const result = await handler.handleCommand("agent", "pause agent_1", "admin@example.com");
      expect(result.response_type).toBe("ephemeral");
      expect(result.text).toContain("agent_1");
      expect(result.text).toContain("paused");
    });

    it("routes resume command correctly", async () => {
      mockFindUnique.mockResolvedValue(mockUser);
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(mockPausedAgent);
      mockTransition.mockResolvedValue({ ...mockPausedAgent, state: AgentState.RUNNING });

      const result = await handler.handleCommand("agent", "resume agent_2", "admin@example.com");
      expect(result.response_type).toBe("ephemeral");
      expect(result.text).toContain("agent_2");
      expect(result.text).toContain("resumed");
    });

    it("routes status command correctly", async () => {
      mockFindUnique.mockResolvedValue(mockUser);
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(mockAgent);

      const result = await handler.handleCommand("agent", "status agent_1", "admin@example.com");
      expect(result.response_type).toBe("ephemeral");
      expect(result.text).toContain("agent_1");
      expect(result.text).toContain("RUNNING");
    });

    it("routes list command correctly", async () => {
      mockFindUnique.mockResolvedValue(mockOwnerUser);
      mockFindMany.mockResolvedValue([mockAgent]);

      const result = await handler.handleCommand("agent", "list", "owner@example.com");
      expect(result.response_type).toBe("ephemeral");
      expect(result.text).toContain("agent_1");
    });

    it("returns error for unknown command", async () => {
      mockFindUnique.mockResolvedValue(mockUser);

      const result = await handler.handleCommand("agent", "destroy agent_1", "admin@example.com");
      expect(result.response_type).toBe("ephemeral");
      expect(result.text).toContain("Unknown command");
    });

    it("returns error for empty text", async () => {
      mockFindUnique.mockResolvedValue(mockUser);

      const result = await handler.handleCommand("agent", "", "admin@example.com");
      expect(result.response_type).toBe("ephemeral");
      expect(result.text).toContain("Usage");
    });
  });

  describe("authorization", () => {
    it("allows ADMIN role users", async () => {
      mockFindUnique.mockResolvedValue(mockUser);
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(mockAgent);
      mockTransition.mockResolvedValue({ ...mockAgent, state: AgentState.PAUSED });

      const result = await handler.handleCommand("agent", "pause agent_1", "admin@example.com");
      expect(result.text).toContain("paused");
    });

    it("allows OWNER role users", async () => {
      mockFindUnique.mockResolvedValue(mockOwnerUser);
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(mockAgent);
      mockTransition.mockResolvedValue({ ...mockAgent, state: AgentState.PAUSED });

      const result = await handler.handleCommand("agent", "pause agent_1", "owner@example.com");
      expect(result.text).toContain("paused");
    });

    it("rejects VIEWER role users", async () => {
      mockFindUnique.mockResolvedValue(mockViewerUser);

      const result = await handler.handleCommand("agent", "pause agent_1", "viewer@example.com");
      expect(result.response_type).toBe("ephemeral");
      expect(result.text).toContain("not authorized");
    });

    it("rejects unknown Slack users", async () => {
      mockFindUnique.mockResolvedValue(null);

      const result = await handler.handleCommand("agent", "pause agent_1", "nobody@example.com");
      expect(result.response_type).toBe("ephemeral");
      expect(result.text).toContain("not found");
    });
  });

  describe("handlePause", () => {
    it("calls AgentLifecycleService.transition with PAUSED", async () => {
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(mockAgent);
      mockTransition.mockResolvedValue({ ...mockAgent, state: AgentState.PAUSED });

      const result = await handler.handlePause("agent_1", mockUser.id);
      expect(mockTransition).toHaveBeenCalledWith("agent_1", AgentState.PAUSED, mockUser.id);
      expect(result.text).toContain("paused");
    });

    it("returns error for invalid agent ID", async () => {
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(null);

      const result = await handler.handlePause("invalid_id", mockUser.id);
      expect(result.text).toContain("not found");
    });

    it("returns error when transition fails", async () => {
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(mockAgent);
      mockTransition.mockRejectedValue(new Error("Invalid state transition: CREATED -> PAUSED"));

      const result = await handler.handlePause("agent_1", mockUser.id);
      expect(result.text).toContain("Invalid state transition");
    });
  });

  describe("handleResume", () => {
    it("calls AgentLifecycleService.transition with RUNNING", async () => {
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(mockPausedAgent);
      mockTransition.mockResolvedValue({ ...mockPausedAgent, state: AgentState.RUNNING });

      const result = await handler.handleResume("agent_2", mockUser.id);
      expect(mockTransition).toHaveBeenCalledWith("agent_2", AgentState.RUNNING, mockUser.id);
      expect(result.text).toContain("resumed");
    });

    it("returns error for invalid agent ID", async () => {
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(null);

      const result = await handler.handleResume("invalid_id", mockUser.id);
      expect(result.text).toContain("not found");
    });
  });

  describe("handleStatus", () => {
    it("returns current agent state, stage, and cost info", async () => {
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(mockAgent);

      const result = await handler.handleStatus("agent_1", mockUser.id);
      expect(result.text).toContain("RUNNING");
      expect(result.text).toContain("research");
      expect(result.text).toContain("2.5");
      expect(result.text).toContain("10");
    });

    it("returns error for invalid agent ID", async () => {
      mockPrisma.agentInstance.findUnique = vi.fn().mockResolvedValue(null);

      const result = await handler.handleStatus("invalid_id", mockUser.id);
      expect(result.text).toContain("not found");
    });
  });

  describe("handleList", () => {
    it("returns user's running agents", async () => {
      mockFindMany.mockResolvedValue([mockAgent, mockPausedAgent]);

      const result = await handler.handleList(mockOwnerUser.id);
      expect(result.text).toContain("agent_1");
      expect(result.text).toContain("agent_2");
      expect(mockFindMany).toHaveBeenCalledWith({
        where: {
          persona: { ownerUserId: mockOwnerUser.id },
          state: { in: [AgentState.RUNNING, AgentState.PAUSED, AgentState.BLOCKED, AgentState.CREATED] },
        },
        include: { persona: true },
      });
    });

    it("returns message when no agents found", async () => {
      mockFindMany.mockResolvedValue([]);

      const result = await handler.handleList(mockOwnerUser.id);
      expect(result.text).toContain("No active agents");
    });
  });
});
