import { notFound } from "next/navigation";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";
import { SkillForm } from "@/components/skill-form";

export default async function EditSkillPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("ADMIN");
  const { id } = await params;

  const skill = await prisma.skill.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      description: true,
      category: true,
      tools: true,
      promptTemplate: true,
      approvalDefault: true,
      archived: true,
    },
  });

  if (!skill || skill.archived) notFound();

  const registry = createDefaultRegistry();
  const adapterNames = registry.listAvailable();

  const availableTools = adapterNames.flatMap((adapterName) => {
    const adapter = registry.getAdapter(adapterName);
    return adapter.getAvailableTools().map((tool) => ({
      ref: `${adapterName}.${tool.name}`,
      description: tool.description,
      adapter: adapterName,
    }));
  });

  return (
    <div>
      <div className="mb-6">
        <Link
          href="/dashboard/skills"
          className="text-sm hover:underline"
          style={{ color: "#FF6B2C" }}
        >
          &larr; Back to Skills
        </Link>
        <h1
          className="mt-2 text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "#0F1D2F" }}
        >
          Edit Skill
        </h1>
      </div>

      <div
        className="rounded-lg bg-white p-5"
        style={{ border: "1px solid rgba(15,29,47,0.08)" }}
      >
        <SkillForm
          availableTools={availableTools}
          skill={{
            id: skill.id,
            name: skill.name,
            description: skill.description,
            category: skill.category,
            tools: skill.tools,
            promptTemplate: skill.promptTemplate,
            approvalDefault: skill.approvalDefault as { type: string; approverRoles: string[] } | null,
          }}
        />
      </div>
    </div>
  );
}
