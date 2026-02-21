import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreateWorkflowSchema } from "@/lib/validation";

export async function GET() {
  try {
    await requireAuth();

    const [data, total] = await Promise.all([
      prisma.workflowTemplate.findMany({
        include: {
          _count: { select: { workflowSkills: true } },
          createdBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.workflowTemplate.count(),
    ]);

    return NextResponse.json({ data, total });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireRole("ADMIN");
    const body = await request.json();
    const parsed = CreateWorkflowSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Validate all skillIds exist
    const skillIds = parsed.data.skills.map((s) => s.skillId);
    const existingSkills = await prisma.skill.findMany({
      where: { id: { in: skillIds }, archived: false },
      select: { id: true },
    });
    const existingIds = new Set(existingSkills.map((s) => s.id));
    const missingIds = skillIds.filter((id) => !existingIds.has(id));
    if (missingIds.length > 0) {
      return NextResponse.json(
        { error: "Skills not found", missingIds },
        { status: 400 },
      );
    }

    // Validate rejectToSkillId references a skill in the same workflow
    for (const skillEntry of parsed.data.skills) {
      if (skillEntry.rejectToSkillId && !skillIds.includes(skillEntry.rejectToSkillId)) {
        return NextResponse.json(
          { error: `rejectToSkillId "${skillEntry.rejectToSkillId}" must reference a skill in this workflow` },
          { status: 400 },
        );
      }
    }

    const workflow = await prisma.$transaction(async (tx) => {
      const wf = await tx.workflowTemplate.create({
        data: {
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          createdById: session.user.id,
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
        action: "WORKFLOW_CREATED",
        resourceType: "WorkflowTemplate",
        resourceId: workflow.id,
        details: { name: workflow.name, skillCount: parsed.data.skills.length },
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json(workflow, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
