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
          className={`rounded-full px-3 py-1 text-sm font-medium ${
            selectedCategory === "ALL"
              ? "bg-blue-600 text-white"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          All
        </button>
        {SKILL_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              selectedCategory === cat
                ? "bg-blue-600 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-gray-500" data-testid="empty-message">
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
