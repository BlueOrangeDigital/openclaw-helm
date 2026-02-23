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

  const inputClass =
    "w-full rounded-md px-3 py-2 text-sm shadow-sm focus:outline-none focus:border-[#FF6B2C] focus:ring-1 focus:ring-[#FF6B2C]";
  const inputStyle = { border: "1px solid var(--border-default)", color: "var(--text-primary)" };

  return (
    <div>
      <h1
        className="mb-6 text-2xl font-bold"
        style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
      >
        {existingWorkflow ? "Edit Workflow" : "New Workflow"}
      </h1>

      <div className="mb-6 space-y-4">
        <div>
          <label htmlFor="workflow-name" className="mb-1 block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
            Name
          </label>
          <input
            id="workflow-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
            style={inputStyle}
            placeholder="Workflow name"
          />
        </div>
        <div>
          <label htmlFor="workflow-description" className="mb-1 block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
            Description
          </label>
          <input
            id="workflow-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
            style={inputStyle}
            placeholder="Optional description"
          />
        </div>
      </div>

      {error && (
        <div
          className="mb-4 rounded-md p-3 text-sm"
          style={{ background: "rgba(220,38,38,0.08)", color: "#DC2626" }}
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div
          className="rounded-lg p-4"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <h2 className="mb-3 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
            Available Skills
          </h2>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search skills..."
            className={`mb-3 ${inputClass}`}
            style={inputStyle}
            data-testid="skill-search"
          />
          <ul className="space-y-2" data-testid="available-skills">
            {filteredSkills.map((skill) => (
              <li key={skill.id}>
                <button
                  type="button"
                  onClick={() => addSkill(skill)}
                  className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-[#F7F5F0]"
                  style={{ border: "1px solid var(--border-default)" }}
                  data-testid={`add-skill-${skill.id}`}
                >
                  <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                    {skill.name}
                  </span>
                  <span
                    className="rounded-full px-2 py-0.5 text-xs"
                    style={{ background: "var(--border-divider)", color: "var(--text-muted)" }}
                  >
                    {skill.category}
                  </span>
                </button>
              </li>
            ))}
            {filteredSkills.length === 0 && (
              <li className="text-sm" style={{ color: "var(--text-muted)" }}>
                No skills found.
              </li>
            )}
          </ul>
        </div>

        <div
          className="rounded-lg p-4"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-default)" }}
        >
          <h2 className="mb-3 text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
            Pipeline
          </h2>
          {pipeline.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }} data-testid="empty-pipeline">
              No skills added yet. Click a skill to add it.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="pipeline">
              {pipeline.map((item, index) => (
                <li
                  key={`${item.skillId}-${index}`}
                  className="flex items-center justify-between rounded-md px-3 py-2"
                  style={{ border: "1px solid var(--border-default)" }}
                  data-testid={`pipeline-item-${index}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                      {index + 1}.
                    </span>
                    <span className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                      {item.name}
                    </span>
                    <span
                      className="rounded-full px-2 py-0.5 text-xs"
                      style={{ background: "var(--border-divider)", color: "var(--text-muted)" }}
                    >
                      {item.category}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => moveUp(index)}
                      disabled={index === 0}
                      className="rounded px-1.5 py-0.5 text-xs disabled:opacity-30"
                      style={{ color: "var(--text-muted)" }}
                      aria-label={`Move ${item.name} up`}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      onClick={() => moveDown(index)}
                      disabled={index === pipeline.length - 1}
                      className="rounded px-1.5 py-0.5 text-xs disabled:opacity-30"
                      style={{ color: "var(--text-muted)" }}
                      aria-label={`Move ${item.name} down`}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSkill(index)}
                      className="rounded px-1.5 py-0.5 text-xs"
                      style={{ color: "#DC2626" }}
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
          className="rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          style={{ background: "var(--accent)" }}
        >
          {saving ? "Saving..." : "Save Workflow"}
        </button>
      </div>
    </div>
  );
}
