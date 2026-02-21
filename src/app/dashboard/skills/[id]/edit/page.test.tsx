// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

class NotFoundError extends Error {
  constructor() {
    super("NEXT_NOT_FOUND");
    this.name = "NotFoundError";
  }
}

const mockNotFound = vi.fn(() => {
  throw new NotFoundError();
});

vi.mock("next/navigation", () => ({
  notFound: (...args: unknown[]) => mockNotFound(...args),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const mockRequireRole = vi.fn();
vi.mock("@/lib/auth", () => ({
  requireRole: (...args: unknown[]) => mockRequireRole(...args),
}));

const mockFindUnique = vi.fn();
vi.mock("@/server/db/client", () => ({
  prisma: {
    skill: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
    },
  },
}));

vi.mock("@/server/integrations/registry-setup", () => ({
  createDefaultRegistry: () => ({
    listAvailable: () => ["apollo", "slack"],
    getAdapter: (name: string) => ({
      name,
      getAvailableTools: () => [
        { name: "searchPeople", description: "Search people" },
      ],
    }),
  }),
}));

const mockSkill = {
  id: "skill-1",
  name: "Lead Research",
  description: "Research leads",
  category: "RESEARCH",
  tools: ["apollo.searchPeople"],
  promptTemplate: "Find leads matching {{criteria}}",
  approvalDefault: null,
  archived: false,
};

beforeEach(() => {
  vi.restoreAllMocks();
  mockRequireRole.mockResolvedValue({
    user: { id: "user-1", role: "ADMIN" },
  });
  mockFindUnique.mockResolvedValue(mockSkill);
});

describe("EditSkillPage", () => {
  it("renders edit form with pre-populated data", async () => {
    const { default: EditSkillPage } = await import("./page");
    const jsx = await EditSkillPage({
      params: Promise.resolve({ id: "skill-1" }),
    });
    render(jsx);

    expect(screen.getByText("Edit Skill")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Lead Research");
    expect(screen.getByLabelText("Description")).toHaveValue("Research leads");
    expect(screen.getByLabelText("Category")).toHaveValue("RESEARCH");
    expect(screen.getByLabelText("Prompt Template")).toHaveValue(
      "Find leads matching {{criteria}}",
    );
    expect(screen.getByTestId("submit-button")).toHaveTextContent("Update Skill");
  });

  it("shows back link to skills page", async () => {
    const { default: EditSkillPage } = await import("./page");
    const jsx = await EditSkillPage({
      params: Promise.resolve({ id: "skill-1" }),
    });
    render(jsx);

    const backLink = screen.getByText("← Back to Skills");
    expect(backLink).toHaveAttribute("href", "/dashboard/skills");
  });

  it("requires ADMIN role", async () => {
    const { default: EditSkillPage } = await import("./page");
    await EditSkillPage({
      params: Promise.resolve({ id: "skill-1" }),
    });

    expect(mockRequireRole).toHaveBeenCalledWith("ADMIN");
  });

  it("calls notFound for archived skill", async () => {
    mockFindUnique.mockResolvedValue({ ...mockSkill, archived: true });

    const { default: EditSkillPage } = await import("./page");
    await expect(
      EditSkillPage({ params: Promise.resolve({ id: "skill-1" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(mockNotFound).toHaveBeenCalled();
  });

  it("calls notFound when skill does not exist", async () => {
    mockFindUnique.mockResolvedValue(null);

    const { default: EditSkillPage } = await import("./page");
    await expect(
      EditSkillPage({ params: Promise.resolve({ id: "nonexistent" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    expect(mockNotFound).toHaveBeenCalled();
  });
});
