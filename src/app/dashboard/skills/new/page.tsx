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
          className="text-sm hover:underline"
          style={{ color: "var(--accent)" }}
        >
          &larr; Back to Skills
        </Link>
        <h1
          className="mt-2 text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
        >
          Create Skill
        </h1>
      </div>

      <div
        className="rounded-lg p-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
      >
        <SkillForm availableTools={availableTools} />
      </div>
    </div>
  );
}
