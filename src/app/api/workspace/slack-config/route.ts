import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { SlackWorkspaceConfigSchema } from "@/lib/validation";
import { CredentialStore } from "@/server/integrations/credential-store";
import { validateSlackConfigToken } from "./slack-api";

export async function PUT(request: NextRequest) {
  try {
    const session = await requireRole("ADMIN");

    const body = await request.json();
    const parsed = SlackWorkspaceConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Validate the token with Slack API
    let workspaceInfo: { team_id: string; team: string };
    try {
      workspaceInfo = await validateSlackConfigToken(parsed.data.configToken);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "unknown_error";
      return NextResponse.json(
        { error: `Slack token validation failed: ${message}` },
        { status: 400 },
      );
    }

    // Encrypt tokens
    const store = new CredentialStore(prisma);
    const encryptedConfigToken = store.encrypt(parsed.data.configToken);
    const encryptedRefreshToken = store.encrypt(parsed.data.refreshToken);

    // Upsert workspace config
    await prisma.slackWorkspaceConfig.upsert({
      where: { workspaceId: workspaceInfo.team_id },
      update: {
        workspaceName: workspaceInfo.team,
        configToken: encryptedConfigToken,
        refreshToken: encryptedRefreshToken,
        tokenExpiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000), // 12 hours
        userId: session.user.id,
      },
      create: {
        workspaceId: workspaceInfo.team_id,
        workspaceName: workspaceInfo.team,
        configToken: encryptedConfigToken,
        refreshToken: encryptedRefreshToken,
        tokenExpiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000), // 12 hours
        userId: session.user.id,
      },
    });

    return NextResponse.json({
      workspaceId: workspaceInfo.team_id,
      workspaceName: workspaceInfo.team,
      status: "connected",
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

export async function GET(_request: NextRequest) {
  try {
    await requireRole("ADMIN");

    const config = await prisma.slackWorkspaceConfig.findFirst({
      select: {
        workspaceId: true,
        workspaceName: true,
      },
    });

    if (!config) {
      return NextResponse.json({ status: "not_configured" });
    }

    return NextResponse.json({
      status: "connected",
      workspaceId: config.workspaceId,
      workspaceName: config.workspaceName,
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
