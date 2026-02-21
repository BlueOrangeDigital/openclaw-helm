import { requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { notFound } from "next/navigation";
import { WorkflowBuilder } from "@/components/workflow-builder";

export default async function EditWorkflowPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("ADMIN");

  const { id } = await params;

  const workflow = await prisma.workflowTemplate.findUnique({
    where: { id },
    include: {
      workflowSkills: {
        orderBy: { position: "asc" },
        include: {
          skill: { select: { id: true, name: true, category: true } },
        },
      },
    },
  });

  if (!workflow) {
    notFound();
  }

  const availableSkills = await prisma.skill.findMany({
    where: { archived: false },
    select: { id: true, name: true, description: true, category: true },
  });

  return (
    <WorkflowBuilder
      availableSkills={availableSkills}
      existingWorkflow={{
        id: workflow.id,
        name: workflow.name,
        description: workflow.description,
        skills: workflow.workflowSkills.map((ws) => ({
          skillId: ws.skillId,
          skill: ws.skill,
        })),
      }}
    />
  );
}
