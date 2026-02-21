import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CostQuerySchema } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const session = await requireAuth();
    const role = session.user.role;

    // Viewer cannot access aggregate cost data
    if (role === "VIEWER") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const parsed = CostQuerySchema.safeParse(Object.fromEntries(searchParams));
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // userId param is admin-only
    if (parsed.data.userId && role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const where =
      role === "ADMIN" ? {} : { persona: { ownerUserId: session.user.id } };

    const agents = await prisma.agentInstance.findMany({
      where,
      include: { persona: true, workflowTemplate: true },
    });

    const agentData = agents.map((a) => {
      const costBudget = Number(a.costBudget);
      const costSpent = Number(a.costSpent);
      const budgetUtilization =
        costBudget > 0 ? (costSpent / costBudget) * 100 : 0;
      const warningThreshold = Number(a.costWarningThreshold);
      const pauseThreshold = Number(a.costPauseThreshold);

      let status: "ok" | "warning" | "exceeded" = "ok";
      if (budgetUtilization >= pauseThreshold) {
        status = "exceeded";
      } else if (budgetUtilization >= warningThreshold) {
        status = "warning";
      }

      return {
        agentId: a.id,
        agentName: a.persona.name,
        personaName: a.persona.name,
        workflowName: a.workflowTemplate.name,
        costBudget,
        costSpent,
        budgetUtilization,
        status,
        costWarningThreshold: warningThreshold,
        costPauseThreshold: pauseThreshold,
      };
    });

    const totalCost = agentData.reduce((sum, a) => sum + a.costSpent, 0);

    // Get totalTokens from CostEvent aggregate
    const tokenAggregate = await prisma.costEvent.aggregate({
      where:
        role === "ADMIN"
          ? {}
          : {
              agentInstance: { persona: { ownerUserId: session.user.id } },
            },
      _sum: { inputTokens: true, outputTokens: true },
    });
    const totalTokens =
      (tokenAggregate._sum.inputTokens ?? 0) +
      (tokenAggregate._sum.outputTokens ?? 0);

    return NextResponse.json({
      agents: agentData,
      summary: {
        totalCost,
        totalTokens,
        activeAgents: agentData.length,
        avgCostPerAgent:
          agentData.length > 0 ? totalCost / agentData.length : 0,
      },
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
