import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { ApprovalService } from "@/server/services/approval";
import { AgentLifecycleService } from "@/server/services/agent-lifecycle";

export async function GET() {
  try {
    const session = await requireAuth();
    const userId = session.user.id;
    const isAdmin = session.user.role === "ADMIN";

    if (isAdmin) {
      const approvals = await prisma.approvalRequest.findMany({
        where: { status: "PENDING" },
        orderBy: { createdAt: "asc" },
      });
      return NextResponse.json(approvals);
    }

    const lifecycle = new AgentLifecycleService(prisma);
    const approvalService = new ApprovalService(prisma, lifecycle);
    const approvals = await approvalService.findPending(userId);
    return NextResponse.json(approvals);
  } catch (error: unknown) {
    if (error instanceof Error && "status" in error) {
      const status = (error as Error & { status: number }).status;
      return NextResponse.json({ error: error.message }, { status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
