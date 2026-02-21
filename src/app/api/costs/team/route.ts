import { NextRequest, NextResponse } from "next/server";
import { requireRoleOneOf } from "@/lib/auth";
import { costTrackingService } from "@/server/services/cost-tracking";

export async function GET(request: NextRequest) {
  try {
    await requireRoleOneOf(["ADMIN"]);

    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from") ?? undefined;
    const to = searchParams.get("to") ?? undefined;

    const dateRange =
      from || to ? { from, to } : undefined;

    const result = await costTrackingService.getTeamCosts(dateRange);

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
