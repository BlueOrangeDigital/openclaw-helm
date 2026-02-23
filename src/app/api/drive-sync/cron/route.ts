import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import { DriveSyncService } from "@/server/services/drive-sync";
import { DriveApiClientImpl } from "@/server/integrations/google/drive-api-client";
import { GoogleOAuthClientImpl } from "@/server/integrations/google/google-oauth-client";

function verifyBearerToken(request: NextRequest): boolean {
  const secret = process.env.DRIVE_SYNC_CRON_SECRET;
  if (!secret) return false;

  const authHeader = request.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;

  const token = authHeader.slice(7);

  // Pad both buffers to the same length to avoid timing leak on length comparison
  const maxLen = Math.max(token.length, secret.length);
  const tokenBuf = Buffer.alloc(maxLen);
  const secretBuf = Buffer.alloc(maxLen);
  Buffer.from(token).copy(tokenBuf);
  Buffer.from(secret).copy(secretBuf);

  // Use timing-safe comparison, but also check lengths match
  return timingSafeEqual(tokenBuf, secretBuf) && token.length === secret.length;
}

export async function POST(request: NextRequest) {
  const secret = process.env.DRIVE_SYNC_CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "Cron secret not configured" },
      { status: 500 },
    );
  }

  if (!verifyBearerToken(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const service = new DriveSyncService(
    prisma,
    new DriveApiClientImpl(),
    new GoogleOAuthClientImpl(
      process.env.GOOGLE_CLIENT_ID!,
      process.env.GOOGLE_CLIENT_SECRET!,
    ),
  );

  const results = await service.syncAllDue();

  return NextResponse.json({
    synced: results.length,
    results,
  });
}
