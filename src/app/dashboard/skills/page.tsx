import Link from "next/link";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { Plus } from "lucide-react";
import { SkillsPageClient } from "./skills-page-client";

export default async function SkillsPage() {
  const session = await requireAuth();
  const isAdmin = session.user.role === "ADMIN";

  const skills = await prisma.skill.findMany({
    where: { archived: false },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      description: true,
      category: true,
      tools: true,
      archived: true,
    },
  });

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1
          className="text-2xl font-bold"
          style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
        >
          Skills
        </h1>
        {isAdmin && (
          <Link
            href="/dashboard/skills/new"
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium text-white"
            style={{ background: "var(--accent)" }}
            data-testid="create-skill-link"
          >
            <Plus className="h-4 w-4" />
            Create Skill
          </Link>
        )}
      </div>

      <SkillsPageClient skills={skills} isAdmin={isAdmin} />
    </div>
  );
}
