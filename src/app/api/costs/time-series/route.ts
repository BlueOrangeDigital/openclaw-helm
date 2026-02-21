import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { CostQuerySchema } from "@/lib/validation";
import { costTrackingService } from "@/server/services/cost-tracking";

export async function GET(request: NextRequest) {
  try {
    const session = await requireAuth();
    const role = session.user.role;

    const { searchParams } = new URL(request.url);
    const parsed = CostQuerySchema.safeParse(Object.fromEntries(searchParams));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Non-admin cannot pass userId param
    if (parsed.data.userId && role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let filters = parsed.data;
    let ownerUserId: string | undefined;

    if (role === "VIEWER") {
      // VIEWER gets team totals only — strip agentId and userId params
      const { agentId: _a, userId: _u, ...rest } = filters;
      filters = { ...rest };
      ownerUserId = undefined;
    } else if (role === "OWNER") {
      ownerUserId = session.user.id;
    }
    // ADMIN: no restrictions

    const result = await costTrackingService.getTimeSeries(
      filters,
      ownerUserId,
    );

    return NextResponse.json(result);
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
