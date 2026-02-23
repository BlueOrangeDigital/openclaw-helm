import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { WritingStyleRequestSchema } from "@/lib/validation";
import { WritingStyleService } from "@/server/services/writing-style";
import { InMemoryRateLimiter } from "@/server/lib/rate-limiter";
import { UserProfileService } from "@/server/services/user-profile";
import { AuditLogService } from "@/server/services/audit-log";

const rateLimiter = new InMemoryRateLimiter(10, 60 * 60 * 1000); // 10 per hour

export async function POST(request: Request) {
  try {
    const session = await requireAuth();

    const limitResult = rateLimiter.check(session.user.id);
    if (!limitResult.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded" },
        {
          status: 429,
          headers: {
            "Retry-After": String(Math.ceil(limitResult.retryAfterMs / 1000)),
          },
        },
      );
    }

    const body = await request.json();
    const parsed = WritingStyleRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const writingStyleService = new WritingStyleService();
    const writingStyleSummary = await writingStyleService.extractWritingStyle(parsed.data.samples);

    const auditLog = new AuditLogService(prisma);
    const profileService = new UserProfileService(prisma, auditLog);
    await profileService.updateWritingStyle(
      session.user.id,
      writingStyleSummary,
      parsed.data.samples,
    );

    return NextResponse.json({ writingStyleSummary });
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
