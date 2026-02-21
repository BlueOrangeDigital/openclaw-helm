import type { PrismaClient, AuditLog, ActorType, Prisma } from "@prisma/client";

interface LogInput {
  actorType: ActorType;
  actorId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details?: Prisma.InputJsonValue;
  outcome: string;
  agentInstanceId?: string;
}

export class AuditLogService {
  constructor(private readonly prisma: PrismaClient) {}

  async log(input: LogInput): Promise<AuditLog> {
    return this.prisma.auditLog.create({
      data: {
        actorType: input.actorType,
        actorId: input.actorId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        details: input.details ?? {},
        outcome: input.outcome,
        agentInstanceId: input.agentInstanceId,
      },
    });
  }

  async findByResource(
    resourceType: string,
    resourceId: string,
    limit = 50,
  ): Promise<AuditLog[]> {
    return this.prisma.auditLog.findMany({
      where: { resourceType, resourceId },
      orderBy: { timestamp: "desc" },
      take: limit,
    });
  }
}
