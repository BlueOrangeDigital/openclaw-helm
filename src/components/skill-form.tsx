"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SKILL_CATEGORIES } from "@/lib/validation";

interface AvailableTool {
  ref: string;
  description: string;
  adapter: string;
}

export interface SkillFormProps {
  availableTools: AvailableTool[];
  skill?: {
    id: string;
    name: string;
    description: string;
    category: string;
    tools: unknown;
    promptTemplate: string;
    approvalDefault?: { type: string; approverRoles: string[] } | null;
  };
}

export function SkillForm({ availableTools, skill }: SkillFormProps) {
  const router = useRouter();
  const isEdit = !!skill?.id;

  const existingTools = Array.isArray(skill?.tools) ? (skill.tools as string[]) : [];

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [selectedTools, setSelectedTools] = useState<string[]>(existingTools);
  const [promptTemplate, setPromptTemplate] = useState(skill?.promptTemplate ?? "");

  function toggleTool(ref: string) {
    setSelectedTools((prev) =>
      prev.includes(ref) ? prev.filter((t) => t !== ref) : [...prev, ref],
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setValidationErrors({});

    const form = new FormData(e.currentTarget);
    const name = (form.get("name") as string).trim();
    const description = (form.get("description") as string).trim();
    const category = form.get("category") as string;

    const errors: Record<string, string> = {};
    if (!name) errors.name = "Name is required";
    if (name.length > 100) errors.name = "Name must be 100 characters or less";
    if (!description) errors.description = "Description is required";
    if (description.length > 500) errors.description = "Description must be 500 characters or less";
    if (selectedTools.length === 0) errors.tools = "At least one tool is required";
    if (!promptTemplate.trim()) errors.promptTemplate = "Prompt template is required";

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      setLoading(false);
      return;
    }

    const body: Record<string, unknown> = {
      name,
      description,
      category,
      tools: selectedTools,
      promptTemplate: promptTemplate.trim(),
    };

    try {
      const url = isEdit ? `/api/skills/${skill.id}` : "/api/skills";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to save skill");
        return;
      }

      router.push("/dashboard/skills");
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full rounded-md px-3 py-2 text-sm shadow-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]";
  const inputStyle = { border: "1px solid var(--border-default)", color: "var(--text-primary)" };

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-5" data-testid="skill-form">
      {error && (
        <div
          className="rounded-md p-3 text-sm"
          style={{ background: "rgba(220,38,38,0.08)", color: "#DC2626" }}
          data-testid="form-error"
        >
          {error}
        </div>
      )}

      <div>
        <label htmlFor="name" className="mb-1 block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          maxLength={100}
          defaultValue={skill?.name ?? ""}
          className={inputClass}
          style={inputStyle}
        />
        {validationErrors.name && (
          <p className="mt-1 text-xs" style={{ color: "#DC2626" }} data-testid="error-name">{validationErrors.name}</p>
        )}
      </div>

      <div>
        <label htmlFor="description" className="mb-1 block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Description
        </label>
        <textarea
          id="description"
          name="description"
          maxLength={500}
          rows={3}
          defaultValue={skill?.description ?? ""}
          className={inputClass}
          style={inputStyle}
        />
        {validationErrors.description && (
          <p className="mt-1 text-xs" style={{ color: "#DC2626" }} data-testid="error-description">{validationErrors.description}</p>
        )}
      </div>

      <div>
        <label htmlFor="category" className="mb-1 block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Category
        </label>
        <select
          id="category"
          name="category"
          defaultValue={skill?.category ?? SKILL_CATEGORIES[0]}
          className={inputClass}
          style={inputStyle}
        >
          {SKILL_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      <div>
        <span className="mb-1 block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Tools
        </span>
        <div
          className="max-h-48 space-y-1 overflow-y-auto rounded-md p-3"
          style={{ border: "1px solid var(--border-default)" }}
        >
          {availableTools.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>No tools available</p>
          ) : (
            availableTools.map((tool) => (
              <label
                key={tool.ref}
                className="flex items-center gap-2 text-sm"
                style={{ color: "var(--text-primary)" }}
              >
                <input
                  type="checkbox"
                  checked={selectedTools.includes(tool.ref)}
                  onChange={() => toggleTool(tool.ref)}
                  className="rounded"
                  style={{ borderColor: "var(--border-default)" }}
                  data-testid={`tool-checkbox-${tool.ref}`}
                />
                <span>{tool.ref}</span>
                {tool.description && (
                  <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                    - {tool.description}
                  </span>
                )}
              </label>
            ))
          )}
        </div>
        {validationErrors.tools && (
          <p className="mt-1 text-xs" style={{ color: "#DC2626" }} data-testid="error-tools">{validationErrors.tools}</p>
        )}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label htmlFor="promptTemplate" className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
            Prompt Template
          </label>
          <span className="text-xs" style={{ color: "var(--text-muted)" }} data-testid="char-count">
            {promptTemplate.length}/10000
          </span>
        </div>
        <textarea
          id="promptTemplate"
          name="promptTemplate"
          rows={6}
          maxLength={10000}
          value={promptTemplate}
          onChange={(e) => setPromptTemplate(e.target.value)}
          className={inputClass}
          style={inputStyle}
        />
        {validationErrors.promptTemplate && (
          <p className="mt-1 text-xs" style={{ color: "#DC2626" }} data-testid="error-promptTemplate">{validationErrors.promptTemplate}</p>
        )}
      </div>

      <button
        type="submit"
        disabled={loading}
        className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        style={{ background: "var(--accent)" }}
        data-testid="submit-button"
      >
        {loading ? "Saving..." : isEdit ? "Update Skill" : "Create Skill"}
      </button>
    </form>
  );
}
