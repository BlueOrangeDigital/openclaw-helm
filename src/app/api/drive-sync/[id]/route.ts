import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { UpdateSyncConfigSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string }> };

async function loadConfigWithOwnerCheck(id: string, userId: string, role: string) {
  const config = await prisma.driveSyncConfig.findUniqueOrThrow({
    where: { id },
    include: { persona: true },
  });
  if (role !== "ADMIN" && config.persona.ownerUserId !== userId) {
    return null;
  }
  return config;
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    const { id } = await params;
    const body = await request.json();

    const parsed = UpdateSyncConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const config = await loadConfigWithOwnerCheck(id, session.user.id, session.user.role);
    if (!config) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updated = await prisma.driveSyncConfig.update({
      where: { id },
      data: parsed.data,
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: session.user.id,
        action: "DRIVE_SYNC_CONFIG_UPDATED",
        resourceType: "DriveSyncConfig",
        resourceId: id,
        details: parsed.data as Record<string, string | number | boolean>,
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json(updated);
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

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const config = await loadConfigWithOwnerCheck(id, session.user.id, session.user.role);
    if (!config) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await prisma.driveSyncConfig.delete({ where: { id } });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: session.user.id,
        action: "DRIVE_SYNC_CONFIG_DELETED",
        resourceType: "DriveSyncConfig",
        resourceId: id,
        details: {},
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json({ success: true });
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
