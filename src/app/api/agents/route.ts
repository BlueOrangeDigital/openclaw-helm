import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreateAgentSchema } from "@/lib/validation";
import { WorkflowDefinitionResolver } from "@/server/services/workflow-definition-resolver";

export async function GET() {
  try {
    const session = await requireAuth();
    const user = session.user;

    const where =
      user.role === "ADMIN"
        ? {}
        : { persona: { ownerUserId: user.id } };

    const agents = await prisma.agentInstance.findMany({
      where,
      include: { persona: true, workflowTemplate: true },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(agents);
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

export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    const body = await request.json();
    const parsed = CreateAgentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Snapshot-on-launch: resolve skills into stageDefinitions before creating agent
    const resolver = new WorkflowDefinitionResolver(prisma);
    const resolvedStages = await resolver.resolve(parsed.data.workflowTemplateId);

    if (resolvedStages.length > 0) {
      await prisma.workflowTemplate.update({
        where: { id: parsed.data.workflowTemplateId },
        data: { stageDefinitions: resolvedStages as unknown as Record<string, unknown>[] },
      });
    }

    const agent = await prisma.agentInstance.create({
      data: {
        personaId: parsed.data.personaId,
        workflowTemplateId: parsed.data.workflowTemplateId,
        workflowVersion: parsed.data.workflowVersion,
        pollingIntervalMin: parsed.data.pollingIntervalMin,
        costBudget: parsed.data.costBudget,
        state: "CREATED",
      },
      include: { persona: true, workflowTemplate: true },
    });

    return NextResponse.json(agent, { status: 201 });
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
