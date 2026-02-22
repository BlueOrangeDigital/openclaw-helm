import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreateSyncConfigSchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const session = await requireAuth();
    const user = session.user;
    const personaId = request.nextUrl.searchParams.get("personaId");

    if (!personaId) {
      return NextResponse.json(
        { error: "personaId query parameter is required" },
        { status: 400 },
      );
    }

    const persona = await prisma.persona.findUniqueOrThrow({
      where: { id: personaId },
    });

    if (user.role !== "ADMIN" && persona.ownerUserId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const configs = await prisma.driveSyncConfig.findMany({
      where: { personaId },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(configs);
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    const user = session.user;
    const body = await request.json();

    const parsed = CreateSyncConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const persona = await prisma.persona.findUniqueOrThrow({
      where: { id: parsed.data.personaId },
    });

    if (user.role !== "ADMIN" && persona.ownerUserId !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // DoS control: max 10 configs per persona
    const count = await prisma.driveSyncConfig.count({
      where: { personaId: parsed.data.personaId },
    });
    if (count >= 10) {
      return NextResponse.json(
        { error: "Maximum 10 sync configs per persona" },
        { status: 409 },
      );
    }

    const config = await prisma.driveSyncConfig.create({
      data: {
        personaId: parsed.data.personaId,
        driveFolderId: parsed.data.driveFolderId,
        driveFolderName: parsed.data.driveFolderName ?? null,
        syncIntervalMin: parsed.data.syncIntervalMin,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: user.id,
        action: "DRIVE_SYNC_CONFIG_CREATED",
        resourceType: "DriveSyncConfig",
        resourceId: config.id,
        details: {
          personaId: parsed.data.personaId,
          driveFolderId: parsed.data.driveFolderId,
        },
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json(config, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json(
        { error: error.message },
        { status: (error as { status: number }).status },
      );
    }
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
