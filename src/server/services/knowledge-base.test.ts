import { describe, it, expect, vi, beforeEach } from "vitest";
import { KnowledgeBaseService } from "./knowledge-base";
import type { PrismaClient, KnowledgeDocument } from "@prisma/client";

const mockPrisma = {
  knowledgeDocument: {
    create: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    findUniqueOrThrow: vi.fn(),
  },
} as unknown as PrismaClient;

const mockDocument: KnowledgeDocument = {
  id: "doc_1",
  personaId: "persona_1",
  sourceType: "MANUAL",
  sourceUri: null,
  title: "Onboarding Guide",
  contentHash: null,
  embeddingS3Key: null,
  status: "PENDING_REVIEW",
  approvedById: null,
  driveFileId: null,
  lastSyncedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("KnowledgeBaseService", () => {
  let service: KnowledgeBaseService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new KnowledgeBaseService(mockPrisma);
  });

  describe("upload", () => {
    it("creates document with PENDING_REVIEW status and MANUAL sourceType", async () => {
      (mockPrisma.knowledgeDocument.create as ReturnType<typeof vi.fn>).mockResolvedValue(mockDocument);

      const result = await service.upload({
        personaId: "persona_1",
        title: "Onboarding Guide",
      });

      expect(mockPrisma.knowledgeDocument.create).toHaveBeenCalledWith({
        data: {
          personaId: "persona_1",
          title: "Onboarding Guide",
          sourceType: "MANUAL",
          sourceUri: null,
          contentHash: null,
          status: "PENDING_REVIEW",
        },
      });
      expect(result).toEqual(mockDocument);
    });

    it("handles optional fields (sourceUri, contentHash)", async () => {
      const docWithOptionals: KnowledgeDocument = {
        ...mockDocument,
        sourceUri: "https://example.com/doc.pdf",
        contentHash: "abc123",
      };
      (mockPrisma.knowledgeDocument.create as ReturnType<typeof vi.fn>).mockResolvedValue(docWithOptionals);

      const result = await service.upload({
        personaId: "persona_1",
        title: "Onboarding Guide",
        sourceUri: "https://example.com/doc.pdf",
        contentHash: "abc123",
      });

      expect(mockPrisma.knowledgeDocument.create).toHaveBeenCalledWith({
        data: {
          personaId: "persona_1",
          title: "Onboarding Guide",
          sourceType: "MANUAL",
          sourceUri: "https://example.com/doc.pdf",
          contentHash: "abc123",
          status: "PENDING_REVIEW",
        },
      });
      expect(result).toEqual(docWithOptionals);
    });
  });

  describe("listByPersona", () => {
    it("returns all documents for a persona ordered by createdAt desc", async () => {
      const docs = [mockDocument, { ...mockDocument, id: "doc_2", title: "FAQ" }];
      (mockPrisma.knowledgeDocument.findMany as ReturnType<typeof vi.fn>).mockResolvedValue(docs);

      const result = await service.listByPersona("persona_1");

      expect(mockPrisma.knowledgeDocument.findMany).toHaveBeenCalledWith({
        where: { personaId: "persona_1" },
        orderBy: { createdAt: "desc" },
      });
      expect(result).toEqual(docs);
    });
  });

  describe("listActive", () => {
    it("returns only ACTIVE documents", async () => {
      const activeDoc: KnowledgeDocument = { ...mockDocument, status: "ACTIVE" };
      (mockPrisma.knowledgeDocument.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([activeDoc]);

      const result = await service.listActive("persona_1");

      expect(mockPrisma.knowledgeDocument.findMany).toHaveBeenCalledWith({
        where: { personaId: "persona_1", status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
      });
      expect(result).toEqual([activeDoc]);
    });
  });

  describe("approve", () => {
    it("updates status to ACTIVE and sets approvedById", async () => {
      const approvedDoc: KnowledgeDocument = {
        ...mockDocument,
        status: "ACTIVE",
        approvedById: "admin_1",
      };
      (mockPrisma.knowledgeDocument.update as ReturnType<typeof vi.fn>).mockResolvedValue(approvedDoc);

      const result = await service.approve("doc_1", "admin_1");

      expect(mockPrisma.knowledgeDocument.update).toHaveBeenCalledWith({
        where: { id: "doc_1" },
        data: {
          status: "ACTIVE",
          approvedById: "admin_1",
        },
      });
      expect(result).toEqual(approvedDoc);
    });
  });

  describe("archive", () => {
    it("updates status to ARCHIVED", async () => {
      const archivedDoc: KnowledgeDocument = { ...mockDocument, status: "ARCHIVED" };
      (mockPrisma.knowledgeDocument.update as ReturnType<typeof vi.fn>).mockResolvedValue(archivedDoc);

      const result = await service.archive("doc_1");

      expect(mockPrisma.knowledgeDocument.update).toHaveBeenCalledWith({
        where: { id: "doc_1" },
        data: { status: "ARCHIVED" },
      });
      expect(result).toEqual(archivedDoc);
    });
  });

  describe("getById", () => {
    it("returns a single document", async () => {
      (mockPrisma.knowledgeDocument.findUniqueOrThrow as ReturnType<typeof vi.fn>).mockResolvedValue(mockDocument);

      const result = await service.getById("doc_1");

      expect(mockPrisma.knowledgeDocument.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: "doc_1" },
      });
      expect(result).toEqual(mockDocument);
    });
  });
});
