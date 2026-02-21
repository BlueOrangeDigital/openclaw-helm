// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

import { WorkflowBuilder, type WorkflowBuilderProps } from "./workflow-builder";

const mockSkills = [
  { id: "sk-1", name: "Research Leads", description: "Find leads", category: "RESEARCH" },
  { id: "sk-2", name: "Draft Email", description: "Write email", category: "OUTREACH" },
  { id: "sk-3", name: "CRM Update", description: "Update CRM", category: "CRM" },
];

const defaultProps: WorkflowBuilderProps = {
  availableSkills: mockSkills,
};

function renderBuilder(overrides: Partial<WorkflowBuilderProps> = {}) {
  return render(<WorkflowBuilder {...defaultProps} {...overrides} />);
}

beforeEach(() => {
  vi.restoreAllMocks();
  mockPush.mockClear();
});

describe("WorkflowBuilder", () => {
  it("renders available skills in left panel", () => {
    renderBuilder();

    expect(screen.getByText("Available Skills")).toBeInTheDocument();
    expect(screen.getByText("Research Leads")).toBeInTheDocument();
    expect(screen.getByText("Draft Email")).toBeInTheDocument();
    expect(screen.getByText("CRM Update")).toBeInTheDocument();
  });

  it("clicking a skill adds it to the pipeline", () => {
    renderBuilder();

    fireEvent.click(screen.getByTestId("add-skill-sk-1"));

    expect(screen.getByTestId("pipeline")).toBeInTheDocument();
    expect(screen.getByTestId("pipeline-item-0")).toHaveTextContent(
      "Research Leads"
    );
  });

  it("up/down buttons reorder skills in pipeline", () => {
    renderBuilder();

    fireEvent.click(screen.getByTestId("add-skill-sk-1"));
    fireEvent.click(screen.getByTestId("add-skill-sk-2"));

    // Initially: Research Leads (0), Draft Email (1)
    expect(screen.getByTestId("pipeline-item-0")).toHaveTextContent(
      "Research Leads"
    );
    expect(screen.getByTestId("pipeline-item-1")).toHaveTextContent(
      "Draft Email"
    );

    // Move Draft Email up
    fireEvent.click(screen.getByLabelText("Move Draft Email up"));

    expect(screen.getByTestId("pipeline-item-0")).toHaveTextContent(
      "Draft Email"
    );
    expect(screen.getByTestId("pipeline-item-1")).toHaveTextContent(
      "Research Leads"
    );

    // Move Draft Email down (it's now at index 0)
    fireEvent.click(screen.getByLabelText("Move Draft Email down"));

    expect(screen.getByTestId("pipeline-item-0")).toHaveTextContent(
      "Research Leads"
    );
    expect(screen.getByTestId("pipeline-item-1")).toHaveTextContent(
      "Draft Email"
    );
  });

  it("remove button removes skill from pipeline", () => {
    renderBuilder();

    fireEvent.click(screen.getByTestId("add-skill-sk-1"));
    expect(screen.getByTestId("pipeline-item-0")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Remove Research Leads"));

    expect(screen.queryByTestId("pipeline-item-0")).not.toBeInTheDocument();
    expect(screen.getByTestId("empty-pipeline")).toBeInTheDocument();
  });

  it("shows validation error when saving empty pipeline", async () => {
    renderBuilder();

    fireEvent.click(screen.getByText("Save Workflow"));

    expect(
      screen.getByText("Pipeline must have at least one skill.")
    ).toBeInTheDocument();
  });

  it("save posts correct payload to /api/workflows", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ id: "wf-new" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderBuilder();

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "My Workflow" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "A test workflow" },
    });
    fireEvent.click(screen.getByTestId("add-skill-sk-1"));
    fireEvent.click(screen.getByTestId("add-skill-sk-2"));

    fireEvent.click(screen.getByText("Save Workflow"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "My Workflow",
          description: "A test workflow",
          skills: [{ skillId: "sk-1" }, { skillId: "sk-2" }],
        }),
      });
    });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/dashboard/workflows");
    });
  });

  it("in edit mode, pre-populates pipeline from existingWorkflow", () => {
    renderBuilder({
      existingWorkflow: {
        id: "wf-existing",
        name: "Existing Flow",
        description: "Already exists",
        skills: [
          {
            skillId: "sk-1",
            skill: { id: "sk-1", name: "Research Leads", category: "RESEARCH" },
          },
          {
            skillId: "sk-3",
            skill: { id: "sk-3", name: "CRM Update", category: "CRM" },
          },
        ],
      },
    });

    expect(screen.getByText("Edit Workflow")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Existing Flow")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Already exists")).toBeInTheDocument();
    expect(screen.getByTestId("pipeline-item-0")).toHaveTextContent(
      "Research Leads"
    );
    expect(screen.getByTestId("pipeline-item-1")).toHaveTextContent(
      "CRM Update"
    );
  });

  it("in edit mode, save sends PUT to /api/workflows/[id]", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderBuilder({
      existingWorkflow: {
        id: "wf-existing",
        name: "Existing Flow",
        description: "Already exists",
        skills: [
          {
            skillId: "sk-1",
            skill: { id: "sk-1", name: "Research Leads", category: "RESEARCH" },
          },
        ],
      },
    });

    fireEvent.click(screen.getByText("Save Workflow"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/workflows/wf-existing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Existing Flow",
          description: "Already exists",
          skills: [{ skillId: "sk-1" }],
        }),
      });
    });
  });

  it("search filters available skills", () => {
    renderBuilder();

    fireEvent.change(screen.getByTestId("skill-search"), {
      target: { value: "CRM" },
    });

    expect(screen.getByText("CRM Update")).toBeInTheDocument();
    expect(screen.queryByText("Research Leads")).not.toBeInTheDocument();
    expect(screen.queryByText("Draft Email")).not.toBeInTheDocument();
  });

  it("shows error on save failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: "Validation failed" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderBuilder();

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Test" },
    });
    fireEvent.click(screen.getByTestId("add-skill-sk-1"));
    fireEvent.click(screen.getByText("Save Workflow"));

    await waitFor(() => {
      expect(screen.getByText("Validation failed")).toBeInTheDocument();
    });
  });

  it("shows name required error when name is empty", async () => {
    renderBuilder();

    fireEvent.click(screen.getByTestId("add-skill-sk-1"));
    fireEvent.click(screen.getByText("Save Workflow"));

    expect(screen.getByText("Name is required.")).toBeInTheDocument();
  });
});
