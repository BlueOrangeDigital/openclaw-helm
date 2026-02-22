import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

type RouteContext = { params: Promise<{ id: string }> };

const LOCK_TIMEOUT_MS = 30 * 60 * 1000;

export async function GET(_request: NextRequest, { params }: RouteContext) {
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

    const documentCount = await prisma.knowledgeDocument.count({
      where: { personaId: config.personaId, sourceType: "DRIVE_SYNC" },
    });
    const pendingApproval = await prisma.knowledgeDocument.count({
      where: {
        personaId: config.personaId,
        sourceType: "DRIVE_SYNC",
        status: "PENDING_REVIEW",
      },
    });

    return NextResponse.json({
      configId: config.id,
      enabled: config.enabled,
      lastSyncedAt: config.lastSyncedAt?.toISOString() ?? null,
      lastError: config.lastError,
      syncInProgress:
        config.syncLockedAt !== null &&
        Date.now() - config.syncLockedAt.getTime() < LOCK_TIMEOUT_MS,
      documentCount,
      pendingApproval,
    });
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
