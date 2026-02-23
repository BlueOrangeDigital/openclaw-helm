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

const categoryStyles: Record<string, { bg: string; color: string }> = {
  RESEARCH: { bg: "rgba(147,51,234,0.1)", color: "#9333EA" },
  OUTREACH: { bg: "rgba(255,107,44,0.1)", color: "var(--accent)" },
  CONTENT: { bg: "rgba(22,163,74,0.1)", color: "#16A34A" },
  CRM: { bg: "rgba(234,88,12,0.1)", color: "#EA580C" },
  ANALYTICS: { bg: "rgba(79,70,229,0.1)", color: "#4F46E5" },
  MONITORING: { bg: "rgba(202,138,4,0.1)", color: "#CA8A04" },
  OTHER: { bg: "var(--border-divider)", color: "var(--text-muted)" },
};

export function SkillCard({ skill, isAdmin }: SkillCardProps) {
  const [archiving, setArchiving] = useState(false);
  const [archived, setArchived] = useState(false);

  const toolList = Array.isArray(skill.tools) ? skill.tools : [];
  const toolCount = toolList.length;
  const cat = categoryStyles[skill.category] ?? categoryStyles.OTHER;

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
      className="rounded-lg p-5 transition-shadow hover:shadow-md"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
      data-testid="skill-card"
    >
      <div className="flex items-start justify-between">
        <h3 className="font-semibold" style={{ color: "var(--text-primary)" }}>
          {skill.name}
        </h3>
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-medium"
          style={{ background: cat.bg, color: cat.color }}
          data-testid="category-badge"
        >
          {skill.category}
        </span>
      </div>

      <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>
        {skill.description}
      </p>

      <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }} data-testid="tool-count">
        {toolCount} {toolCount === 1 ? "tool" : "tools"}
      </p>

      {isAdmin && (
        <div className="mt-4 flex gap-3">
          <Link
            href={`/dashboard/skills/${skill.id}/edit`}
            className="text-sm font-medium"
            style={{ color: "var(--accent)" }}
            data-testid="edit-link"
          >
            Edit
          </Link>
          <button
            type="button"
            onClick={handleArchive}
            disabled={archiving}
            className="text-sm font-medium disabled:opacity-50"
            style={{ color: "#DC2626" }}
            data-testid="archive-button"
          >
            {archiving ? "Archiving..." : "Archive"}
          </button>
        </div>
      )}
    </div>
  );
}
