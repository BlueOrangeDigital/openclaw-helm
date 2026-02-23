import { describe, it, expect, vi, beforeEach } from "vitest";
import { UserProfileService } from "./user-profile";
import type { PrismaClient, UserProfile } from "@prisma/client";

const mockAuditLog = { log: vi.fn() };

const mockPrisma = {
  userProfile: {
    findUnique: vi.fn(),
    create: vi.fn(),
    upsert: vi.fn(),
    update: vi.fn(),
  },
} as unknown as PrismaClient;

const mockProfile: UserProfile = {
  id: "profile_1",
  userId: "user_1",
  title: "CEO",
  company: "Blue Orange Digital",
  companyDescription: "AI consulting",
  industry: "Technology",
  tone: "professional",
  formalityLevel: "semi-formal",
  preferredSignOff: "Best, Josh",
  writingStyleSummary: null,
  sampleWriting: [],
  onboardingCompleted: false,
  department: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("UserProfileService", () => {
  let service: UserProfileService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new UserProfileService(mockPrisma, mockAuditLog as never);
  });

  describe("getByUserId", () => {
    it("returns profile when it exists", async () => {
      vi.mocked(mockPrisma.userProfile.findUnique).mockResolvedValue(mockProfile);
      const result = await service.getByUserId("user_1");
      expect(result).toEqual(mockProfile);
      expect(mockPrisma.userProfile.findUnique).toHaveBeenCalledWith({
        where: { userId: "user_1" },
      });
    });

    it("returns null when profile does not exist", async () => {
      vi.mocked(mockPrisma.userProfile.findUnique).mockResolvedValue(null);
      const result = await service.getByUserId("user_nonexistent");
      expect(result).toBeNull();
    });
  });

  describe("upsert", () => {
    it("logs profile.created when no prior profile exists", async () => {
      vi.mocked(mockPrisma.userProfile.findUnique).mockResolvedValue(null);
      vi.mocked(mockPrisma.userProfile.upsert).mockResolvedValue(mockProfile);

      await service.upsert("user_1", {
        title: "CEO",
        company: "Blue Orange Digital",
      });

      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "profile.created",
          resourceType: "UserProfile",
          resourceId: "user_1",
        }),
      );
    });

    it("logs profile.updated when profile already exists", async () => {
      vi.mocked(mockPrisma.userProfile.findUnique).mockResolvedValue(mockProfile);
      vi.mocked(mockPrisma.userProfile.upsert).mockResolvedValue(mockProfile);

      await service.upsert("user_1", { title: "CTO" });

      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "profile.updated",
          resourceType: "UserProfile",
          resourceId: "user_1",
        }),
      );
    });
  });

  describe("completeOnboarding", () => {
    it("marks onboarding as completed and logs audit", async () => {
      const completed = { ...mockProfile, onboardingCompleted: true };
      vi.mocked(mockPrisma.userProfile.upsert).mockResolvedValue(completed);

      const result = await service.completeOnboarding("user_1");

      expect(result.onboardingCompleted).toBe(true);
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: "profile.onboarding_completed" }),
      );
    });
  });

  describe("updateWritingStyle", () => {
    it("updates writing style summary and samples, and logs audit", async () => {
      const updated = {
        ...mockProfile,
        writingStyleSummary: "Concise and direct",
        sampleWriting: ["sample 1"],
      };
      vi.mocked(mockPrisma.userProfile.update).mockResolvedValue(updated);

      const result = await service.updateWritingStyle("user_1", "Concise and direct", ["sample 1"]);

      expect(result.writingStyleSummary).toBe("Concise and direct");
      expect(mockPrisma.userProfile.update).toHaveBeenCalledWith({
        where: { userId: "user_1" },
        data: {
          writingStyleSummary: "Concise and direct",
          sampleWriting: ["sample 1"],
        },
      });
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: "profile.writing_style_updated" }),
      );
    });
  });
});
