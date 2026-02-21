import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreateWorkflowSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
  _request: NextRequest,
  context: RouteContext,
) {
  try {
    await requireAuth();
    const { id } = await context.params;

    const workflow = await prisma.workflowTemplate.findUnique({
      where: { id },
      include: {
        workflowSkills: {
          include: { skill: true, rejectToSkill: { select: { id: true, name: true } } },
          orderBy: { position: "asc" },
        },
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });

    if (!workflow) {
      return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
    }

    return NextResponse.json(workflow);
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
    const parsed = CreateWorkflowSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const existing = await prisma.workflowTemplate.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
    }

    // Reject if any agent instance is actively running this workflow
    const activeAgents = await prisma.agentInstance.count({
      where: {
        workflowTemplateId: id,
        state: { in: ["RUNNING", "BLOCKED"] },
      },
    });
    if (activeAgents > 0) {
      return NextResponse.json(
        { error: "Cannot update workflow while agents are actively running on it" },
        { status: 409 },
      );
    }

    // Validate all skillIds exist
    const skillIds = parsed.data.skills.map((s) => s.skillId);
    const existingSkills = await prisma.skill.findMany({
      where: { id: { in: skillIds }, archived: false },
      select: { id: true },
    });
    const existingIds = new Set(existingSkills.map((s) => s.id));
    const missingIds = skillIds.filter((sid) => !existingIds.has(sid));
    if (missingIds.length > 0) {
      return NextResponse.json(
        { error: "Skills not found", missingIds },
        { status: 400 },
      );
    }

    // Validate rejectToSkillId references
    for (const skillEntry of parsed.data.skills) {
      if (skillEntry.rejectToSkillId && !skillIds.includes(skillEntry.rejectToSkillId)) {
        return NextResponse.json(
          { error: `rejectToSkillId "${skillEntry.rejectToSkillId}" must reference a skill in this workflow` },
          { status: 400 },
        );
      }
    }

    const workflow = await prisma.$transaction(async (tx) => {
      // Delete existing workflow skills
      await tx.workflowSkill.deleteMany({ where: { workflowTemplateId: id } });

      // Update workflow and create new skills
      const wf = await tx.workflowTemplate.update({
        where: { id },
        data: {
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          workflowSkills: {
            create: parsed.data.skills.map((skill, index) => ({
              skillId: skill.skillId,
              position: index,
              approvalOverride: skill.approvalOverride ?? undefined,
              rejectToSkillId: skill.rejectToSkillId ?? undefined,
            })),
          },
        },
        include: {
          workflowSkills: {
            include: { skill: true },
            orderBy: { position: "asc" },
          },
        },
      });
      return wf;
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: session.user.id,
        action: "WORKFLOW_UPDATED",
        resourceType: "WorkflowTemplate",
        resourceId: id,
        details: { name: workflow.name, skillCount: parsed.data.skills.length },
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json(workflow);
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
