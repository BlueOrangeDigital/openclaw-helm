import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { ApprovalService } from "@/server/services/approval";
import { AgentLifecycleService } from "@/server/services/agent-lifecycle";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const session = await requireAuth();
    const { id } = await params;
    const body = await request.json();
    const { status } = body as { status: "APPROVED" | "REJECTED" };

    if (!status || !["APPROVED", "REJECTED"].includes(status)) {
      return NextResponse.json(
        { error: "Invalid status. Must be APPROVED or REJECTED." },
        { status: 400 },
      );
    }

    const userId = session.user.id;
    const isAdmin = session.user.role === "ADMIN";

    const lifecycle = new AgentLifecycleService(prisma);
    const approvalService = new ApprovalService(prisma, lifecycle);
    const approval = await approvalService.resolve(id, status, userId, isAdmin);

    return NextResponse.json(approval);
  } catch (error: unknown) {
    if (error instanceof Error && "status" in error) {
      const status = (error as Error & { status: number }).status;
      return NextResponse.json({ error: error.message }, { status });
    }
    if (error instanceof Error && error.message.includes("not authorized")) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
