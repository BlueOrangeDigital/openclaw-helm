import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const role = session.user.role;

    // Viewer cannot access individual agent cost data
    if (role === "VIEWER") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;

    const agent = await prisma.agentInstance.findUniqueOrThrow({
      where: { id },
      include: { persona: true },
    });

    // IDOR check: OWNER can only access their own agents
    if (role !== "ADMIN" && agent.persona.ownerUserId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const events = await prisma.costEvent.findMany({
      where: { agentInstanceId: id },
      orderBy: { timestamp: "desc" },
      take: 100,
    });

    return NextResponse.json({
      agent: {
        id: agent.id,
        costBudget: Number(agent.costBudget),
        costSpent: Number(agent.costSpent),
        costWarningThreshold: Number(agent.costWarningThreshold),
        costPauseThreshold: Number(agent.costPauseThreshold),
        budgetUtilization:
          Number(agent.costBudget) > 0
            ? (Number(agent.costSpent) / Number(agent.costBudget)) * 100
            : 0,
      },
      events,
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
