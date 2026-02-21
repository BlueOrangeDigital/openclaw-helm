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

    // Client-side validation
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

  return (
    <form onSubmit={handleSubmit} className="max-w-lg space-y-5" data-testid="skill-form">
      {error && (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700" data-testid="form-error">
          {error}
        </div>
      )}

      <div>
        <label
          htmlFor="name"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          maxLength={100}
          defaultValue={skill?.name ?? ""}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
        {validationErrors.name && (
          <p className="mt-1 text-xs text-red-600" data-testid="error-name">{validationErrors.name}</p>
        )}
      </div>

      <div>
        <label
          htmlFor="description"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Description
        </label>
        <textarea
          id="description"
          name="description"
          maxLength={500}
          rows={3}
          defaultValue={skill?.description ?? ""}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
        {validationErrors.description && (
          <p className="mt-1 text-xs text-red-600" data-testid="error-description">{validationErrors.description}</p>
        )}
      </div>

      <div>
        <label
          htmlFor="category"
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          Category
        </label>
        <select
          id="category"
          name="category"
          defaultValue={skill?.category ?? SKILL_CATEGORIES[0]}
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        >
          {SKILL_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      <div>
        <span className="mb-1 block text-sm font-medium text-gray-700">
          Tools
        </span>
        <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-gray-300 p-3">
          {availableTools.length === 0 ? (
            <p className="text-sm text-gray-500">No tools available</p>
          ) : (
            availableTools.map((tool) => (
              <label
                key={tool.ref}
                className="flex items-center gap-2 text-sm text-gray-700"
              >
                <input
                  type="checkbox"
                  checked={selectedTools.includes(tool.ref)}
                  onChange={() => toggleTool(tool.ref)}
                  className="rounded border-gray-300"
                  data-testid={`tool-checkbox-${tool.ref}`}
                />
                <span>{tool.ref}</span>
                {tool.description && (
                  <span className="text-xs text-gray-400">
                    - {tool.description}
                  </span>
                )}
              </label>
            ))
          )}
        </div>
        {validationErrors.tools && (
          <p className="mt-1 text-xs text-red-600" data-testid="error-tools">{validationErrors.tools}</p>
        )}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label
            htmlFor="promptTemplate"
            className="block text-sm font-medium text-gray-700"
          >
            Prompt Template
          </label>
          <span className="text-xs text-gray-400" data-testid="char-count">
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
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
        {validationErrors.promptTemplate && (
          <p className="mt-1 text-xs text-red-600" data-testid="error-promptTemplate">{validationErrors.promptTemplate}</p>
        )}
      </div>

      <button
        type="submit"
        disabled={loading}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        data-testid="submit-button"
      >
        {loading ? "Saving..." : isEdit ? "Update Skill" : "Create Skill"}
      </button>
    </form>
  );
}
