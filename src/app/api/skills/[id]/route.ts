import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { UpdateSkillSchema } from "@/lib/validation";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";

function validateToolsAgainstRegistry(tools: string[]): string[] {
  const registry = createDefaultRegistry();
  const adapterNames = registry.listAvailable();
  const invalid: string[] = [];
  for (const tool of tools) {
    const dotIndex = tool.indexOf(".");
    const adapterName = tool.substring(0, dotIndex);
    const methodName = tool.substring(dotIndex + 1);
    if (!adapterNames.includes(adapterName)) {
      invalid.push(tool);
      continue;
    }
    const adapter = registry.getAdapter(adapterName);
    const adapterTools = adapter.getAvailableTools();
    if (!adapterTools.some((t) => t.name === methodName)) {
      invalid.push(tool);
    }
  }
  return invalid;
}

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
  _request: NextRequest,
  context: RouteContext,
) {
  try {
    const session = await requireAuth();
    const { id } = await context.params;
    const isAdmin = session.user.role === "ADMIN";

    const select: Record<string, boolean> = {
      id: true,
      name: true,
      description: true,
      category: true,
      tools: true,
      monitoringConfig: true,
      approvalDefault: true,
      estimatedDurationMinutes: true,
      archived: true,
      createdById: true,
      createdAt: true,
      updatedAt: true,
    };
    if (isAdmin) {
      select.promptTemplate = true;
    }

    const skill = await prisma.skill.findUnique({ where: { id }, select });
    if (!skill || skill.archived) {
      return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    }

    return NextResponse.json(skill);
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  context: RouteContext,
) {
  try {
    const session = await requireRole("ADMIN");
    const { id } = await context.params;
    const body = await request.json();
    const parsed = UpdateSkillSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const existing = await prisma.skill.findUnique({ where: { id } });
    if (!existing || existing.archived) {
      return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    }

    // Reject if skill has active agent instances
    const activeAgents = await prisma.agentInstance.count({
      where: {
        workflowTemplate: {
          workflowSkills: { some: { skillId: id } },
        },
        state: { in: ["RUNNING", "BLOCKED"] },
      },
    });
    if (activeAgents > 0) {
      return NextResponse.json(
        { error: "Cannot update skill while agents are actively using it" },
        { status: 409 },
      );
    }

    if (parsed.data.tools) {
      const invalidTools = validateToolsAgainstRegistry(parsed.data.tools);
      if (invalidTools.length > 0) {
        return NextResponse.json(
          { error: "Invalid tool references", invalidTools },
          { status: 400 },
        );
      }
    }

    const updated = await prisma.skill.update({
      where: { id },
      data: parsed.data,
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: session.user.id,
        action: "SKILL_UPDATED",
        resourceType: "Skill",
        resourceId: id,
        details: { changedFields: Object.keys(parsed.data) },
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: RouteContext,
) {
  try {
    const session = await requireRole("ADMIN");
    const { id } = await context.params;

    const existing = await prisma.skill.findUnique({
      where: { id },
      include: { workflowSkills: { take: 1 } },
    });
    if (!existing || existing.archived) {
      return NextResponse.json({ error: "Skill not found" }, { status: 404 });
    }

    if (existing.workflowSkills.length > 0) {
      return NextResponse.json(
        { error: "Cannot delete skill referenced by a workflow. Remove it from workflows first." },
        { status: 409 },
      );
    }

    await prisma.skill.update({
      where: { id },
      data: { archived: true },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: session.user.id,
        action: "SKILL_DELETED",
        resourceType: "Skill",
        resourceId: id,
        details: { name: existing.name },
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
