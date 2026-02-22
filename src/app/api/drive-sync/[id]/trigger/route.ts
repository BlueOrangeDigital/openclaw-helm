import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { DriveSyncService } from "@/server/services/drive-sync";
import { DriveApiClientImpl } from "@/server/integrations/google/drive-api-client";
import { GoogleOAuthClientImpl } from "@/server/integrations/google/google-oauth-client";

type RouteContext = { params: Promise<{ id: string }> };

// In-memory rate limit: 1 trigger per minute per config
const lastTriggerTimes = new Map<string, number>();

export async function POST(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const config = await prisma.driveSyncConfig.findUniqueOrThrow({
      where: { id },
      include: { persona: true },
    });

    if (
      session.user.role !== "ADMIN" &&
      config.persona.ownerUserId !== session.user.id
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Rate limit check
    const lastTrigger = lastTriggerTimes.get(id);
    if (lastTrigger && Date.now() - lastTrigger < 60_000) {
      return NextResponse.json(
        { error: "Rate limited — wait 1 minute between manual syncs" },
        { status: 429 },
      );
    }
    lastTriggerTimes.set(id, Date.now());

    // Audit log for manual trigger
    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: session.user.id,
        action: "DRIVE_SYNC_TRIGGERED",
        resourceType: "DriveSyncConfig",
        resourceId: id,
        details: { personaId: config.personaId },
        outcome: "SUCCESS",
      },
    });

    const service = new DriveSyncService(
      prisma,
      new DriveApiClientImpl(),
      new GoogleOAuthClientImpl(
        process.env.GOOGLE_CLIENT_ID!,
        process.env.GOOGLE_CLIENT_SECRET!,
      ),
    );

    const result = await service.syncFolder(id);
    return NextResponse.json(result);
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
