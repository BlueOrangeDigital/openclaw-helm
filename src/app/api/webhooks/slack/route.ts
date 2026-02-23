import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import { ApprovalService } from "@/server/services/approval";
import { AgentLifecycleService } from "@/server/services/agent-lifecycle";
import { InteractionHandler } from "@/server/integrations/slack/interaction-handler";

const MAX_TIMESTAMP_AGE_SECONDS = 300;

function verifySlackSignature(
  body: string,
  timestamp: string,
  signature: string,
): boolean {
  const sigBaseString = `v0:${timestamp}:${body}`;
  const hmac = crypto.createHmac(
    "sha256",
    process.env.SLACK_SIGNING_SECRET!,
  );
  hmac.update(sigBaseString);
  const computed = `v0=${hmac.digest("hex")}`;
  if (computed.length !== signature.length) return false;
  return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(signature));
}

function isTimestampValid(timestamp: string): boolean {
  const now = Math.floor(Date.now() / 1000);
  const ts = parseInt(timestamp, 10);
  return !isNaN(ts) && Math.abs(now - ts) <= MAX_TIMESTAMP_AGE_SECONDS;
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const timestamp = request.headers.get("X-Slack-Request-Timestamp") ?? "";
    const signature = request.headers.get("X-Slack-Signature") ?? "";

    if (!isTimestampValid(timestamp)) {
      return NextResponse.json(
        { error: "Stale timestamp" },
        { status: 401 },
      );
    }

    if (!verifySlackSignature(rawBody, timestamp, signature)) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const params = new URLSearchParams(rawBody);
    const payloadStr = params.get("payload");
    if (!payloadStr) {
      return NextResponse.json(
        { error: "Missing payload" },
        { status: 400 },
      );
    }

    const payload = JSON.parse(payloadStr);

    const lifecycle = new AgentLifecycleService(prisma);
    const approvalService = new ApprovalService(prisma, lifecycle);
    const handler = new InteractionHandler(approvalService);

    const result = await handler.handleAction(payload);

    return NextResponse.json(result ?? { ok: true });
  } catch (error: unknown) {
    console.error("Slack webhook error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
