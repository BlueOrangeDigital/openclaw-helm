import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { UserProfileService } from "@/server/services/user-profile";
import { AuditLogService } from "@/server/services/audit-log";

export async function POST() {
  try {
    const session = await requireAuth();
    const auditLog = new AuditLogService(prisma);
    const profileService = new UserProfileService(prisma, auditLog);
    const profile = await profileService.completeOnboarding(session.user.id);
    return NextResponse.json({ profile });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
