import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";
import { SkillForm } from "@/components/skill-form";

export default async function NewSkillPage() {
  await requireRole("ADMIN");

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
          className="text-sm text-blue-600 hover:underline"
        >
          &larr; Back to Skills
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-gray-900">
          Create Skill
        </h1>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-5">
        <SkillForm availableTools={availableTools} />
      </div>
    </div>
  );
}
