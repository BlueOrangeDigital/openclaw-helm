"use client";

import { useState } from "react";
import { SkillCard, type SkillCardSkill } from "@/components/skill-card";
import { SKILL_CATEGORIES } from "@/lib/validation";

interface SkillsPageClientProps {
  skills: SkillCardSkill[];
  isAdmin: boolean;
}

export function SkillsPageClient({ skills, isAdmin }: SkillsPageClientProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const filtered =
    selectedCategory === "ALL"
      ? skills
      : skills.filter((s) => s.category === selectedCategory);

  return (
    <div>
      <div className="mb-4 flex gap-2 overflow-x-auto" data-testid="category-filter">
        <button
          type="button"
          onClick={() => setSelectedCategory("ALL")}
          className="rounded-full px-3 py-1 text-sm font-medium"
          style={
            selectedCategory === "ALL"
              ? { background: "#FF6B2C", color: "#FFFFFF" }
              : { background: "rgba(15,29,47,0.06)", color: "#64748B" }
          }
        >
          All
        </button>
        {SKILL_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className="rounded-full px-3 py-1 text-sm font-medium"
            style={
              selectedCategory === cat
                ? { background: "#FF6B2C", color: "#FFFFFF" }
                : { background: "rgba(15,29,47,0.06)", color: "#64748B" }
            }
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm" style={{ color: "#94A3B8" }} data-testid="empty-message">
          No skills found.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((skill) => (
            <SkillCard key={skill.id} skill={skill} isAdmin={isAdmin} />
          ))}
        </div>
      )}
    </div>
  );
}
