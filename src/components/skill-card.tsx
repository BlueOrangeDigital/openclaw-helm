"use client";

import { useState } from "react";
import Link from "next/link";

export interface SkillCardSkill {
  id: string;
  name: string;
  description: string;
  category: string;
  tools: unknown;
  archived: boolean;
}

export interface SkillCardProps {
  skill: SkillCardSkill;
  isAdmin: boolean;
}

const categoryColors: Record<string, string> = {
  RESEARCH: "bg-purple-100 text-purple-700",
  OUTREACH: "bg-blue-100 text-blue-700",
  CONTENT: "bg-green-100 text-green-700",
  CRM: "bg-orange-100 text-orange-700",
  ANALYTICS: "bg-indigo-100 text-indigo-700",
  MONITORING: "bg-yellow-100 text-yellow-700",
  OTHER: "bg-gray-100 text-gray-600",
};

export function SkillCard({ skill, isAdmin }: SkillCardProps) {
  const [archiving, setArchiving] = useState(false);
  const [archived, setArchived] = useState(false);

  const toolList = Array.isArray(skill.tools) ? skill.tools : [];
  const toolCount = toolList.length;

  async function handleArchive() {
    setArchiving(true);
    try {
      const res = await fetch(`/api/skills/${skill.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setArchived(true);
      }
    } finally {
      setArchiving(false);
    }
  }

  if (archived) return null;

  return (
    <div
      className="rounded-lg border border-gray-200 bg-white p-5 transition-shadow hover:shadow-md"
      data-testid="skill-card"
    >
      <div className="flex items-start justify-between">
        <h3 className="font-semibold text-gray-900">{skill.name}</h3>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${categoryColors[skill.category] ?? "bg-gray-100 text-gray-600"}`}
          data-testid="category-badge"
        >
          {skill.category}
        </span>
      </div>

      <p className="mt-2 text-sm text-gray-500">{skill.description}</p>

      <p className="mt-3 text-xs text-gray-400" data-testid="tool-count">
        {toolCount} {toolCount === 1 ? "tool" : "tools"}
      </p>

      {isAdmin && (
        <div className="mt-4 flex gap-3">
          <Link
            href={`/dashboard/skills/${skill.id}/edit`}
            className="text-sm font-medium text-blue-600 hover:underline"
            data-testid="edit-link"
          >
            Edit
          </Link>
          <button
            type="button"
            onClick={handleArchive}
            disabled={archiving}
            className="text-sm font-medium text-red-600 hover:underline disabled:opacity-50"
            data-testid="archive-button"
          >
            {archiving ? "Archiving..." : "Archive"}
          </button>
        </div>
      )}
    </div>
  );
}
