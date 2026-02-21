// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { SkillForm, type SkillFormProps } from "./skill-form";

const mockPush = vi.fn();
const mockRefresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
}));

const defaultTools = [
  { ref: "apollo.searchPeople", description: "Search people", adapter: "apollo" },
  { ref: "slack.sendMessage", description: "Send message", adapter: "slack" },
];

function renderForm(overrides: Partial<SkillFormProps> = {}) {
  const props: SkillFormProps = {
    availableTools: defaultTools,
    ...overrides,
  };
  return render(<SkillForm {...props} />);
}

beforeEach(() => {
  vi.restoreAllMocks();
  mockPush.mockReset();
  mockRefresh.mockReset();
});

describe("SkillForm", () => {
  it("renders all form fields", () => {
    renderForm();
    expect(screen.getByLabelText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Description")).toBeInTheDocument();
    expect(screen.getByLabelText("Category")).toBeInTheDocument();
    expect(screen.getByText("Tools")).toBeInTheDocument();
    expect(screen.getByLabelText("Prompt Template")).toBeInTheDocument();
    expect(screen.getByTestId("submit-button")).toHaveTextContent("Create Skill");
  });

  it("shows validation error when submitting empty form", async () => {
    renderForm();
    fireEvent.click(screen.getByTestId("submit-button"));

    await waitFor(() => {
      expect(screen.getByTestId("error-name")).toHaveTextContent("Name is required");
      expect(screen.getByTestId("error-description")).toHaveTextContent("Description is required");
      expect(screen.getByTestId("error-tools")).toHaveTextContent("At least one tool is required");
      expect(screen.getByTestId("error-promptTemplate")).toHaveTextContent("Prompt template is required");
    });
  });

  it("submits to POST /api/skills for new skill", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ id: "new-skill-1" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderForm();

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "My Skill" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "A test skill" },
    });
    fireEvent.click(screen.getByTestId("tool-checkbox-apollo.searchPeople"));
    fireEvent.change(screen.getByLabelText("Prompt Template"), {
      target: { value: "Do the thing" },
    });

    fireEvent.click(screen.getByTestId("submit-button"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "My Skill",
          description: "A test skill",
          category: "RESEARCH",
          tools: ["apollo.searchPeople"],
          promptTemplate: "Do the thing",
        }),
      });
    });

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/dashboard/skills");
    });
  });

  it("pre-populates form in edit mode", () => {
    renderForm({
      skill: {
        id: "skill-1",
        name: "Existing Skill",
        description: "Existing description",
        category: "OUTREACH",
        tools: ["slack.sendMessage"],
        promptTemplate: "Existing prompt",
      },
    });

    expect(screen.getByLabelText("Name")).toHaveValue("Existing Skill");
    expect(screen.getByLabelText("Description")).toHaveValue("Existing description");
    expect(screen.getByLabelText("Category")).toHaveValue("OUTREACH");
    const checkbox = screen.getByTestId("tool-checkbox-slack.sendMessage") as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    expect(screen.getByLabelText("Prompt Template")).toHaveValue("Existing prompt");
    expect(screen.getByTestId("submit-button")).toHaveTextContent("Update Skill");
  });

  it("submits to PUT /api/skills/[id] in edit mode", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderForm({
      skill: {
        id: "skill-1",
        name: "Existing Skill",
        description: "Existing description",
        category: "OUTREACH",
        tools: ["slack.sendMessage"],
        promptTemplate: "Existing prompt",
      },
    });

    fireEvent.click(screen.getByTestId("submit-button"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/skills/skill-1", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: expect.any(String),
      });
    });
  });

  it("shows character count for prompt template", () => {
    renderForm();
    expect(screen.getByTestId("char-count")).toHaveTextContent("0/10000");

    fireEvent.change(screen.getByLabelText("Prompt Template"), {
      target: { value: "Hello" },
    });

    expect(screen.getByTestId("char-count")).toHaveTextContent("5/10000");
  });

  it("shows API error on failed submission", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: "Duplicate name" }),
    });
    vi.stubGlobal("fetch", mockFetch);

    renderForm();

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "My Skill" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "A test skill" },
    });
    fireEvent.click(screen.getByTestId("tool-checkbox-apollo.searchPeople"));
    fireEvent.change(screen.getByLabelText("Prompt Template"), {
      target: { value: "Do the thing" },
    });

    fireEvent.click(screen.getByTestId("submit-button"));

    await waitFor(() => {
      expect(screen.getByTestId("form-error")).toHaveTextContent("Duplicate name");
    });
  });

  it("displays available tools as checkboxes", () => {
    renderForm();
    expect(screen.getByTestId("tool-checkbox-apollo.searchPeople")).toBeInTheDocument();
    expect(screen.getByTestId("tool-checkbox-slack.sendMessage")).toBeInTheDocument();
    expect(screen.getByText("apollo.searchPeople")).toBeInTheDocument();
    expect(screen.getByText("slack.sendMessage")).toBeInTheDocument();
  });

  it("shows category dropdown with all options", () => {
    renderForm();
    const select = screen.getByLabelText("Category");
    const options = select.querySelectorAll("option");
    expect(options).toHaveLength(7);
    expect(options[0]).toHaveTextContent("RESEARCH");
    expect(options[6]).toHaveTextContent("OTHER");
  });
});
