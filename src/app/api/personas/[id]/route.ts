import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreatePersonaSchema } from "@/lib/validation";
import { CredentialStore } from "@/server/integrations/credential-store";
import { SlackManifestService } from "@/server/services/slack-manifest";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const persona = await prisma.persona.findUnique({
      where: { id },
    });

    if (!persona) {
      return NextResponse.json(
        { error: "Persona not found" },
        { status: 404 },
      );
    }

    if (
      session.user.role !== "ADMIN" &&
      persona.ownerUserId !== session.user.id
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json(persona);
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

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const existing = await prisma.persona.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Persona not found" },
        { status: 404 },
      );
    }

    if (
      session.user.role !== "ADMIN" &&
      existing.ownerUserId !== session.user.id
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    // Use partial schema for updates — strip ownerUserId to prevent transfer
    const updateSchema = CreatePersonaSchema.partial().omit({
      ownerUserId: true,
    });
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { personalityConfig, ...rest } = parsed.data;
    const updateData: Prisma.PersonaUncheckedUpdateInput = { ...rest };
    if (personalityConfig !== undefined) {
      updateData.personalityConfig = personalityConfig as Prisma.InputJsonValue;
    }

    const updated = await prisma.persona.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json(updated);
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

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const existing = await prisma.persona.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Persona not found" },
        { status: 404 },
      );
    }

    if (
      session.user.role !== "ADMIN" &&
      existing.ownerUserId !== session.user.id
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Clean up Slack resources before deleting the persona
    const slackApp = await prisma.slackApp.findUnique({ where: { personaId: id } });
    if (slackApp) {
      try {
        if (slackApp.status === "ACTIVE") {
          // Archive channel
          if (slackApp.botToken && slackApp.channelId) {
            const { WebClient } = await import("@slack/web-api");
            const credentialStore = new CredentialStore(prisma);
            const client = new WebClient(credentialStore.decrypt(slackApp.botToken));
            await client.conversations.archive({ channel: slackApp.channelId });
          }
          // Delete Slack app via manifest
          const credentialStore = new CredentialStore(prisma);
          const slackManifestService = new SlackManifestService(prisma, credentialStore);
          await slackManifestService.deleteApp(slackApp.id);
        }
      } catch (error) {
        console.error("Slack cleanup failed, proceeding with deletion:", error);
      }
    }
    // Cascade delete handles SlackApp + SlackThreadMapping rows

    await prisma.persona.delete({ where: { id } });

    return NextResponse.json({ success: true });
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
