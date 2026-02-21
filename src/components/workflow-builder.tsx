"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface AvailableSkill {
  id: string;
  name: string;
  description: string | null;
  category: string;
}

interface ExistingWorkflowSkill {
  skillId: string;
  skill: { id: string; name: string; category: string };
}

interface ExistingWorkflow {
  id: string;
  name: string;
  description: string | null;
  skills: ExistingWorkflowSkill[];
}

export interface WorkflowBuilderProps {
  availableSkills: AvailableSkill[];
  existingWorkflow?: ExistingWorkflow;
}

interface PipelineItem {
  skillId: string;
  name: string;
  category: string;
}

export function WorkflowBuilder({
  availableSkills,
  existingWorkflow,
}: WorkflowBuilderProps) {
  const router = useRouter();
  const [name, setName] = useState(existingWorkflow?.name ?? "");
  const [description, setDescription] = useState(
    existingWorkflow?.description ?? ""
  );
  const [pipeline, setPipeline] = useState<PipelineItem[]>(
    existingWorkflow?.skills.map((s) => ({
      skillId: s.skillId,
      name: s.skill.name,
      category: s.skill.category,
    })) ?? []
  );
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredSkills = availableSkills.filter(
    (skill) =>
      skill.name.toLowerCase().includes(search.toLowerCase()) ||
      skill.category.toLowerCase().includes(search.toLowerCase())
  );

  function addSkill(skill: AvailableSkill) {
    setPipeline((prev) => [
      ...prev,
      { skillId: skill.id, name: skill.name, category: skill.category },
    ]);
  }

  function removeSkill(index: number) {
    setPipeline((prev) => prev.filter((_, i) => i !== index));
  }

  function moveUp(index: number) {
    if (index === 0) return;
    setPipeline((prev) => {
      const next = [...prev];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next;
    });
  }

  function moveDown(index: number) {
    setPipeline((prev) => {
      if (index >= prev.length - 1) return prev;
      const next = [...prev];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      return next;
    });
  }

  async function handleSave() {
    setError(null);

    if (pipeline.length === 0) {
      setError("Pipeline must have at least one skill.");
      return;
    }

    if (!name.trim()) {
      setError("Name is required.");
      return;
    }

    setSaving(true);

    const payload = {
      name: name.trim(),
      description: description.trim() || undefined,
      skills: pipeline.map((item) => ({ skillId: item.skillId })),
    };

    try {
      const url = existingWorkflow
        ? `/api/workflows/${existingWorkflow.id}`
        : "/api/workflows";
      const method = existingWorkflow ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to save workflow");
        return;
      }

      router.push("/dashboard/workflows");
    } catch {
      setError("Failed to save workflow");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-gray-900">
        {existingWorkflow ? "Edit Workflow" : "New Workflow"}
      </h1>

      <div className="mb-6 space-y-4">
        <div>
          <label
            htmlFor="workflow-name"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
            Name
          </label>
          <input
            id="workflow-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
            placeholder="Workflow name"
          />
        </div>
        <div>
          <label
            htmlFor="workflow-description"
            className="mb-1 block text-sm font-medium text-gray-700"
          >
            Description
          </label>
          <input
            id="workflow-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
            placeholder="Optional description"
          />
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Left panel: Available Skills */}
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">
            Available Skills
          </h2>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search skills..."
            className="mb-3 w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
            data-testid="skill-search"
          />
          <ul className="space-y-2" data-testid="available-skills">
            {filteredSkills.map((skill) => (
              <li key={skill.id}>
                <button
                  type="button"
                  onClick={() => addSkill(skill)}
                  className="flex w-full items-center justify-between rounded-md border border-gray-200 px-3 py-2 text-left text-sm hover:bg-gray-50"
                  data-testid={`add-skill-${skill.id}`}
                >
                  <span className="font-medium text-gray-900">
                    {skill.name}
                  </span>
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                    {skill.category}
                  </span>
                </button>
              </li>
            ))}
            {filteredSkills.length === 0 && (
              <li className="text-sm text-gray-500">No skills found.</li>
            )}
          </ul>
        </div>

        {/* Right panel: Pipeline */}
        <div className="rounded-lg border border-gray-200 bg-white p-4">
          <h2 className="mb-3 text-lg font-semibold text-gray-900">
            Pipeline
          </h2>
          {pipeline.length === 0 ? (
            <p className="text-sm text-gray-500" data-testid="empty-pipeline">
              No skills added yet. Click a skill to add it.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="pipeline">
              {pipeline.map((item, index) => (
                <li
                  key={`${item.skillId}-${index}`}
                  className="flex items-center justify-between rounded-md border border-gray-200 px-3 py-2"
                  data-testid={`pipeline-item-${index}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-gray-400">
                      {index + 1}.
                    </span>
                    <span className="text-sm font-medium text-gray-900">
                      {item.name}
                    </span>
                    <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                      {item.category}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => moveUp(index)}
                      disabled={index === 0}
                      className="rounded px-1.5 py-0.5 text-xs text-gray-500 hover:bg-gray-100 disabled:opacity-30"
                      aria-label={`Move ${item.name} up`}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      onClick={() => moveDown(index)}
                      disabled={index === pipeline.length - 1}
                      className="rounded px-1.5 py-0.5 text-xs text-gray-500 hover:bg-gray-100 disabled:opacity-30"
                      aria-label={`Move ${item.name} down`}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSkill(index)}
                      className="rounded px-1.5 py-0.5 text-xs text-red-500 hover:bg-red-50"
                      aria-label={`Remove ${item.name}`}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-6">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save Workflow"}
        </button>
      </div>
    </div>
  );
}
