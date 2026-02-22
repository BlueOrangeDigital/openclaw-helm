import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { after } from "next/server";
import { prisma } from "@/server/db/client";
import { SlackEventPayloadSchema } from "@/lib/validation";
import { SlackEventHandler } from "@/server/services/slack-event-handler";
import { CredentialStore } from "@/server/integrations/credential-store";
import { ChatService } from "@/server/services/chat-service";

const MAX_TIMESTAMP_AGE_SECONDS = 300;

function verifySlackSignature(
  body: string,
  timestamp: string,
  signature: string,
  signingSecret: string,
): boolean {
  const sigBaseString = `v0:${timestamp}:${body}`;
  const hmac = crypto.createHmac("sha256", signingSecret);
  hmac.update(sigBaseString);
  const computed = `v0=${hmac.digest("hex")}`;
  if (computed.length !== signature.length) return false;
  return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(signature));
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const rawBody = await request.text();
    const timestamp = request.headers.get("x-slack-request-timestamp") ?? "";
    const signature = request.headers.get("x-slack-signature") ?? "";

    // 1. Timestamp staleness check
    const now = Math.floor(Date.now() / 1000);
    const ts = parseInt(timestamp, 10);
    if (isNaN(ts) || Math.abs(now - ts) > MAX_TIMESTAMP_AGE_SECONDS) {
      return NextResponse.json(
        { error: "Stale timestamp" },
        { status: 401 },
      );
    }

    // 2. Parse body
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON" },
        { status: 400 },
      );
    }

    const result = SlackEventPayloadSchema.safeParse(parsed);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid payload" },
        { status: 400 },
      );
    }

    const payload = result.data;

    // Handle url_verification immediately (before signature check — Slack sends
    // these during app setup and the challenge must be echoed back)
    if (payload.type === "url_verification") {
      return NextResponse.json({ challenge: payload.challenge });
    }

    // 3. Lookup SlackApp by api_app_id to get signing secret
    const slackApp = await prisma.slackApp.findFirst({
      where: { slackAppId: payload.api_app_id, status: "ACTIVE" },
      include: { persona: true },
    });

    if (!slackApp) {
      return NextResponse.json(
        { error: "Unknown app: api_app_id not recognized" },
        { status: 401 },
      );
    }

    // 4. Verify HMAC-SHA256 with per-app signing secret
    if (!verifySlackSignature(rawBody, timestamp, signature, slackApp.signingSecret)) {
      return NextResponse.json(
        { error: "Invalid signature" },
        { status: 401 },
      );
    }

    const event = payload.event;

    // 5. Filter bot self-messages
    if (event.user === slackApp.botUserId || event.bot_id) {
      return NextResponse.json({ ok: true });
    }

    // 6. Deduplicate retries
    const retryNum = request.headers.get("x-slack-retry-num");
    if (retryNum) {
      return NextResponse.json({ ok: true });
    }

    // 7. Register async processing before returning 200
    const credentialStore = new CredentialStore(prisma);
    const chatService = new ChatService(
      prisma,
      // These dependencies are only needed for agent-based chat.
      // For Slack persona chat, ChatService will use persona path.
      null as never,
      null as never,
      null as never,
    );
    const eventHandler = new SlackEventHandler(prisma, chatService, credentialStore);

    after(async () => {
      try {
        await eventHandler.handleMessage(slackApp, event, payload.team_id);
      } catch (error) {
        console.error("Slack event handler error:", error);
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    console.error("Slack events webhook error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
