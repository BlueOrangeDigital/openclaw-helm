import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { SlackManifestService } from "@/server/services/slack-manifest";
import { CredentialStore } from "@/server/integrations/credential-store";

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function getManifestService(): SlackManifestService {
  const credentialStore = new CredentialStore(prisma);
  return new SlackManifestService(prisma, credentialStore);
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const persona = await prisma.persona.findUnique({ where: { id } });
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

    // Check if SlackApp already exists for this persona
    const existingApp = await prisma.slackApp.findUnique({
      where: { personaId: id },
    });

    const service = getManifestService();

    if (existingApp) {
      if (existingApp.status === "ACTIVE") {
        return NextResponse.json(
          { error: "Slack app already exists and is active" },
          { status: 409 },
        );
      }

      if (existingApp.status === "PENDING_INSTALL") {
        // Return existing OAuth URL for pending apps
        const credentialStore = new CredentialStore(prisma);
        const clientId = credentialStore.decrypt(existingApp.clientId);
        const oauthUrl = service.generateOAuthUrl({
          clientId,
          oauthState: existingApp.oauthState ?? "",
        });
        return NextResponse.json({
          oauthUrl,
          status: existingApp.status,
        });
      }
    }

    // Verify workspace config exists
    const workspaceConfig = await prisma.slackWorkspaceConfig.findFirst();
    if (!workspaceConfig) {
      return NextResponse.json(
        { error: "Slack workspace not configured. An admin must set up the workspace first." },
        { status: 400 },
      );
    }

    // Create the Slack app
    const slackApp = await service.createApp({
      id: persona.id,
      name: persona.name,
      avatarUrl: persona.avatarUrl,
    });

    // Generate OAuth state
    const oauthState = randomBytes(16).toString("hex");
    const oauthStateExpiresAt = new Date(Date.now() + OAUTH_STATE_TTL_MS);

    const credentialStore = new CredentialStore(prisma);
    const clientId = credentialStore.decrypt(slackApp.clientId);

    // Store state on SlackApp record
    await prisma.slackApp.update({
      where: { id: slackApp.id },
      data: {
        oauthState,
        oauthStateExpiresAt,
      },
    });

    const oauthUrl = service.generateOAuthUrl({
      clientId,
      oauthState,
    });

    return NextResponse.json({
      oauthUrl,
      status: slackApp.status,
    });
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

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const persona = await prisma.persona.findUnique({ where: { id } });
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

    const slackApp = await prisma.slackApp.findUnique({
      where: { personaId: id },
    });

    if (!slackApp) {
      return NextResponse.json({ slackApp: null });
    }

    return NextResponse.json({
      id: slackApp.id,
      slackAppId: slackApp.slackAppId,
      status: slackApp.status,
      channelId: slackApp.channelId,
      channelName: slackApp.channelName,
    });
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
