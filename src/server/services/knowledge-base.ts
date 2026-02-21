import type { PrismaClient, KnowledgeDocument } from "@prisma/client";

export interface UploadDocumentInput {
  personaId: string;
  title: string;
  sourceUri?: string;
  contentHash?: string;
}

export class KnowledgeBaseService {
  constructor(private readonly prisma: PrismaClient) {}

  async upload(input: UploadDocumentInput): Promise<KnowledgeDocument> {
    return this.prisma.knowledgeDocument.create({
      data: {
        personaId: input.personaId,
        title: input.title,
        sourceType: "MANUAL",
        sourceUri: input.sourceUri ?? null,
        contentHash: input.contentHash ?? null,
        status: "PENDING_REVIEW",
      },
    });
  }

  async listByPersona(personaId: string): Promise<KnowledgeDocument[]> {
    return this.prisma.knowledgeDocument.findMany({
      where: { personaId },
      orderBy: { createdAt: "desc" },
    });
  }

  async listActive(personaId: string): Promise<KnowledgeDocument[]> {
    return this.prisma.knowledgeDocument.findMany({
      where: { personaId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
    });
  }

  async approve(docId: string, adminId: string): Promise<KnowledgeDocument> {
    return this.prisma.knowledgeDocument.update({
      where: { id: docId },
      data: {
        status: "ACTIVE",
        approvedById: adminId,
      },
    });
  }

  async archive(docId: string): Promise<KnowledgeDocument> {
    return this.prisma.knowledgeDocument.update({
      where: { id: docId },
      data: { status: "ARCHIVED" },
    });
  }

  async getById(docId: string): Promise<KnowledgeDocument> {
    return this.prisma.knowledgeDocument.findUniqueOrThrow({
      where: { id: docId },
    });
  }
}
