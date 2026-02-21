import { requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { WorkflowBuilder } from "@/components/workflow-builder";

export default async function NewWorkflowPage() {
  await requireRole("ADMIN");

  const availableSkills = await prisma.skill.findMany({
    where: { archived: false },
    select: { id: true, name: true, description: true, category: true },
  });

  return <WorkflowBuilder availableSkills={availableSkills} />;
}
