import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import { SlackOAuthCallbackSchema } from "@/lib/validation";
import { CredentialStore } from "@/server/integrations/credential-store";

/** Maximum channel name collision retries. */
const MAX_CHANNEL_RETRIES = 10;

/**
 * Converts a persona name to a valid Slack channel name.
 * Slack channel names: lowercase, no spaces, max 80 chars, only letters/numbers/hyphens.
 */
function toChannelName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

export async function GET(request: NextRequest) {
  try {
    // Parse and validate query params
    const code = request.nextUrl.searchParams.get("code");
    const state = request.nextUrl.searchParams.get("state");

    const parsed = SlackOAuthCallbackSchema.safeParse({ code, state });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Missing required parameters: code and state" },
        { status: 400 },
      );
    }

    const { code: oauthCode, state: oauthState } = parsed.data;

    // Find SlackApp by oauthState
    const slackApp = await prisma.slackApp.findFirst({
      where: { oauthState },
      include: { persona: true },
    });

    if (!slackApp) {
      return NextResponse.json(
        { error: "Invalid or expired OAuth state" },
        { status: 403 },
      );
    }

    // Check expiration
    if (
      !slackApp.oauthStateExpiresAt ||
      slackApp.oauthStateExpiresAt.getTime() < Date.now()
    ) {
      return NextResponse.json(
        { error: "OAuth state has expired" },
        { status: 403 },
      );
    }

    const credentialStore = new CredentialStore(prisma);
    const clientId = credentialStore.decrypt(slackApp.clientId);
    const clientSecret = credentialStore.decrypt(slackApp.clientSecret);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

    // Exchange code for bot token
    const tokenResponse = await fetch("https://slack.com/api/oauth.v2.access", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code: oauthCode,
        redirect_uri: `${appUrl}/api/integrations/slack/oauth/callback`,
      }).toString(),
    });

    const tokenData = await tokenResponse.json();

    if (!tokenData.ok) {
      return NextResponse.json(
        { error: `Token exchange failed: ${tokenData.error}` },
        { status: 500 },
      );
    }

    const botToken = tokenData.access_token as string;
    const botUserId = tokenData.bot_user_id as string;

    // Create channel with collision handling
    const baseChannelName = toChannelName(slackApp.persona.name);
    let channelId: string | null = null;
    let channelName: string | null = null;

    for (let attempt = 0; attempt <= MAX_CHANNEL_RETRIES; attempt++) {
      const tryName = attempt === 0 ? baseChannelName : `${baseChannelName}-${attempt + 1}`;

      const channelResponse = await fetch("https://slack.com/api/conversations.create", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${botToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: tryName }),
      });

      const channelData = await channelResponse.json();

      if (channelData.ok) {
        channelId = channelData.channel.id as string;
        channelName = channelData.channel.name as string;
        break;
      }

      if (channelData.error !== "name_taken") {
        // Some other error — stop retrying
        break;
      }
    }

    // Post welcome message if channel was created
    if (channelId) {
      await fetch("https://slack.com/api/chat.postMessage", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${botToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          channel: channelId,
          text: `Hello! I'm ${slackApp.persona.name}, your AI persona. I'm now active in this channel.`,
        }),
      });
    }

    // Update SlackApp with token and channel info
    await prisma.slackApp.update({
      where: { id: slackApp.id },
      data: {
        botToken: credentialStore.encrypt(botToken),
        botUserId,
        channelId,
        channelName,
        status: "ACTIVE",
        oauthState: null,
        oauthStateExpiresAt: null,
      },
    });

    // Update persona with channel ID
    if (channelId) {
      await prisma.persona.update({
        where: { id: slackApp.personaId },
        data: { slackChannelId: channelId },
      });
    }

    // Redirect to persona dashboard
    return NextResponse.redirect(
      `${appUrl}/dashboard/personas/${slackApp.personaId}`,
    );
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
