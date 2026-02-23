import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreateProfileSchema } from "@/lib/validation";
import { UserProfileService } from "@/server/services/user-profile";
import { AuditLogService } from "@/server/services/audit-log";

export async function GET() {
  try {
    const session = await requireAuth();
    const profile = await prisma.userProfile.findUnique({
      where: { userId: session.user.id },
    });
    return NextResponse.json({ profile: profile ?? null });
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

export async function PUT(request: Request) {
  try {
    const session = await requireAuth();
    const body = await request.json();
    const parsed = CreateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const auditLog = new AuditLogService(prisma);
    const profileService = new UserProfileService(prisma, auditLog);
    const profile = await profileService.upsert(session.user.id, parsed.data);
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
