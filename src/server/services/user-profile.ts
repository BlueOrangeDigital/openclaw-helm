import type { PrismaClient, UserProfile } from "@prisma/client";
import type { AuditLogService } from "./audit-log";
import type { CreateProfileInput } from "@/lib/validation";

export class UserProfileService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly auditLog: AuditLogService,
  ) {}

  async getByUserId(userId: string): Promise<UserProfile | null> {
    return this.prisma.userProfile.findUnique({
      where: { userId },
    });
  }

  async upsert(userId: string, data: CreateProfileInput): Promise<UserProfile> {
    const existing = await this.prisma.userProfile.findUnique({
      where: { userId },
    });

    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: { ...data },
    });

    await this.auditLog.log({
      actorType: "USER",
      actorId: userId,
      action: existing ? "profile.updated" : "profile.created",
      resourceType: "UserProfile",
      resourceId: userId,
      details: { fields: Object.keys(data) },
      outcome: "SUCCESS",
    });

    return profile;
  }

  async completeOnboarding(userId: string): Promise<UserProfile> {
    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      create: { userId, onboardingCompleted: true },
      update: { onboardingCompleted: true },
    });

    await this.auditLog.log({
      actorType: "USER",
      actorId: userId,
      action: "profile.onboarding_completed",
      resourceType: "UserProfile",
      resourceId: userId,
      outcome: "SUCCESS",
    });

    return profile;
  }

  async updateWritingStyle(
    userId: string,
    writingStyleSummary: string,
    samples: string[],
  ): Promise<UserProfile> {
    const profile = await this.prisma.userProfile.update({
      where: { userId },
      data: {
        writingStyleSummary,
        sampleWriting: samples,
      },
    });

    await this.auditLog.log({
      actorType: "USER",
      actorId: userId,
      action: "profile.writing_style_updated",
      resourceType: "UserProfile",
      resourceId: userId,
      outcome: "SUCCESS",
    });

    return profile;
  }
}
