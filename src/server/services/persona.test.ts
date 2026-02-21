import { describe, it, expect, vi, beforeEach } from "vitest";
import { PersonaService } from "./persona";
import type { PrismaClient, Persona } from "@prisma/client";

const mockPrisma = {
  persona: {
    create: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  auditLog: { create: vi.fn() },
} as unknown as PrismaClient;

const mockPersona: Persona = {
  id: "persona_1",
  ownerUserId: "user_1",
  name: "Scout",
  avatarUrl: null,
  personalityConfig: { tone: "professional" },
  slackBotToken: null,
  slackChannelId: null,
  defaultWorkflowId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("PersonaService", () => {
  let service: PersonaService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PersonaService(mockPrisma);
  });

  it("creates a persona", async () => {
    vi.mocked(mockPrisma.persona.create).mockResolvedValue(mockPersona);

    const result = await service.create({
      name: "Scout",
      ownerUserId: "user_1",
      personalityConfig: { tone: "professional" },
    });

    expect(result.name).toBe("Scout");
    expect(mockPrisma.persona.create).toHaveBeenCalledOnce();
  });

  it("finds personas by owner", async () => {
    vi.mocked(mockPrisma.persona.findMany).mockResolvedValue([mockPersona]);

    const result = await service.findByOwner("user_1");
    expect(result).toHaveLength(1);
    expect(mockPrisma.persona.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerUserId: "user_1" } }),
    );
  });

  it("gets a persona by id", async () => {
    vi.mocked(mockPrisma.persona.findUniqueOrThrow).mockResolvedValue(mockPersona);

    const result = await service.getById("persona_1");
    expect(result.id).toBe("persona_1");
  });
});
