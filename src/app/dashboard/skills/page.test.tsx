// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock("lucide-react", () => ({
  Plus: () => <svg data-testid="plus-icon" />,
}));

const mockSkills = [
  {
    id: "skill-1",
    name: "Lead Research",
    description: "Research leads",
    category: "RESEARCH",
    tools: ["apollo.searchPeople"],
    archived: false,
  },
  {
    id: "skill-2",
    name: "Email Outreach",
    description: "Send emails",
    category: "OUTREACH",
    tools: ["slack.sendMessage", "apollo.getContact"],
    archived: false,
  },
];

const mockRequireAuth = vi.fn();
const mockFindMany = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireAuth: () => mockRequireAuth(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    skill: {
      findMany: (...args: unknown[]) => mockFindMany(...args),
    },
  },
}));

beforeEach(() => {
  vi.restoreAllMocks();
  mockRequireAuth.mockResolvedValue({
    user: { id: "user-1", role: "ADMIN" },
  });
  mockFindMany.mockResolvedValue(mockSkills);
});

describe("SkillsPage", () => {
  it("renders heading and create link for admin", async () => {
    const { default: SkillsPage } = await import("./page");
    const jsx = await SkillsPage();
    render(jsx);

    expect(screen.getByText("Skills")).toBeInTheDocument();
    expect(screen.getByTestId("create-skill-link")).toHaveAttribute(
      "href",
      "/dashboard/skills/new",
    );
  });

  it("renders skill cards", async () => {
    const { default: SkillsPage } = await import("./page");
    const jsx = await SkillsPage();
    render(jsx);

    expect(screen.getByText("Lead Research")).toBeInTheDocument();
    expect(screen.getByText("Email Outreach")).toBeInTheDocument();
  });

  it("does not show create link for non-admin", async () => {
    mockRequireAuth.mockResolvedValue({
      user: { id: "user-1", role: "MEMBER" },
    });

    const { default: SkillsPage } = await import("./page");
    const jsx = await SkillsPage();
    render(jsx);

    expect(screen.queryByTestId("create-skill-link")).not.toBeInTheDocument();
  });

  it("shows empty message when no skills", async () => {
    mockFindMany.mockResolvedValue([]);

    const { default: SkillsPage } = await import("./page");
    const jsx = await SkillsPage();
    render(jsx);

    expect(screen.getByTestId("empty-message")).toHaveTextContent("No skills found.");
  });

  it("queries prisma with correct params", async () => {
    const { default: SkillsPage } = await import("./page");
    await SkillsPage();

    expect(mockFindMany).toHaveBeenCalledWith({
      where: { archived: false },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        description: true,
        category: true,
        tools: true,
        archived: true,
      },
    });
  });
});
