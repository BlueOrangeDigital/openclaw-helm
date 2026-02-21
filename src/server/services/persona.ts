import type { PrismaClient, Persona, Prisma } from "@prisma/client";

interface CreatePersonaServiceInput {
  name: string;
  ownerUserId: string;
  personalityConfig?: Prisma.InputJsonValue;
  avatarUrl?: string;
  slackChannelId?: string;
  defaultWorkflowId?: string;
}

export class PersonaService {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreatePersonaServiceInput): Promise<Persona> {
    return this.prisma.persona.create({
      data: {
        name: input.name,
        ownerUserId: input.ownerUserId,
        personalityConfig: input.personalityConfig ?? {},
        avatarUrl: input.avatarUrl,
        slackChannelId: input.slackChannelId,
        defaultWorkflowId: input.defaultWorkflowId,
      },
    });
  }

  async getById(id: string): Promise<Persona> {
    return this.prisma.persona.findUniqueOrThrow({ where: { id } });
  }

  async findByOwner(ownerUserId: string): Promise<Persona[]> {
    return this.prisma.persona.findMany({
      where: { ownerUserId },
      orderBy: { createdAt: "desc" },
    });
  }

  async update(id: string, data: Partial<CreatePersonaServiceInput>): Promise<Persona> {
    return this.prisma.persona.update({
      where: { id },
      data,
    });
  }
}
