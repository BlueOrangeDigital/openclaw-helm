import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuditLogService } from "./audit-log";
import type { PrismaClient } from "@prisma/client";

const mockPrisma = {
  auditLog: {
    create: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
  },
} as unknown as PrismaClient;

describe("AuditLogService", () => {
  let service: AuditLogService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AuditLogService(mockPrisma);
  });

  it("creates an audit log entry", async () => {
    vi.mocked(mockPrisma.auditLog.create).mockResolvedValue({
      id: "log_1",
      timestamp: new Date(),
      actorType: "USER",
      actorId: "user_1",
      action: "CREATE",
      resourceType: "Persona",
      resourceId: "p_1",
      details: {},
      outcome: "SUCCESS",
      agentInstanceId: null,
    });

    await service.log({
      actorType: "USER",
      actorId: "user_1",
      action: "CREATE",
      resourceType: "Persona",
      resourceId: "p_1",
      outcome: "SUCCESS",
    });

    expect(mockPrisma.auditLog.create).toHaveBeenCalledOnce();
  });

  it("queries logs by resource", async () => {
    vi.mocked(mockPrisma.auditLog.findMany).mockResolvedValue([]);

    const result = await service.findByResource("Persona", "p_1");
    expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { resourceType: "Persona", resourceId: "p_1" },
      }),
    );
    expect(result).toEqual([]);
  });

  it("respects custom limit parameter", async () => {
    vi.mocked(mockPrisma.auditLog.findMany).mockResolvedValue([]);

    await service.findByResource("Persona", "p_1", 10);
    expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 10,
      }),
    );
  });

  it("passes details when provided", async () => {
    vi.mocked(mockPrisma.auditLog.create).mockResolvedValue({
      id: "log_2",
      timestamp: new Date(),
      actorType: "AGENT",
      actorId: "agent_1",
      action: "STATE_TRANSITION",
      resourceType: "AgentInstance",
      resourceId: "agent_1",
      details: { from: "CREATED", to: "RUNNING" },
      outcome: "SUCCESS",
      agentInstanceId: "agent_1",
    });

    await service.log({
      actorType: "AGENT",
      actorId: "agent_1",
      action: "STATE_TRANSITION",
      resourceType: "AgentInstance",
      resourceId: "agent_1",
      details: { from: "CREATED", to: "RUNNING" },
      outcome: "SUCCESS",
      agentInstanceId: "agent_1",
    });

    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        details: { from: "CREATED", to: "RUNNING" },
        agentInstanceId: "agent_1",
      }),
    });
  });
});
