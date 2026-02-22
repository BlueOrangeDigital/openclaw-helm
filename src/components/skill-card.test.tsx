// @vitest-environment jsdom
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { SkillCard, type SkillCardProps } from "./skill-card";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

const defaultProps: SkillCardProps = {
  skill: {
    id: "skill-1",
    name: "Lead Research",
    description: "Researches leads using Apollo and web search",
    category: "RESEARCH",
    tools: ["apollo.searchPeople", "web-research.search"],
    archived: false,
  },
  isAdmin: false,
};

function renderCard(overrides: Partial<SkillCardProps> = {}) {
  return render(<SkillCard {...defaultProps} {...overrides} />);
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("SkillCard", () => {
  it("renders skill name, description, and category badge", () => {
    renderCard();
    expect(screen.getByText("Lead Research")).toBeInTheDocument();
    expect(
      screen.getByText("Researches leads using Apollo and web search"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("category-badge")).toHaveTextContent("RESEARCH");
  });

  it("shows correct tool count", () => {
    renderCard();
    expect(screen.getByTestId("tool-count")).toHaveTextContent("2 tools");
  });

  it("shows singular 'tool' for single tool", () => {
    renderCard({
      skill: { ...defaultProps.skill, tools: ["apollo.searchPeople"] },
    });
    expect(screen.getByTestId("tool-count")).toHaveTextContent("1 tool");
  });

  it("admin sees Edit and Archive buttons", () => {
    renderCard({ isAdmin: true });
    expect(screen.getByTestId("edit-link")).toBeInTheDocument();
    expect(screen.getByTestId("edit-link")).toHaveAttribute(
      "href",
      "/dashboard/skills/skill-1/edit",
    );
    expect(screen.getByTestId("archive-button")).toBeInTheDocument();
  });

  it("non-admin does NOT see Edit or Archive buttons", () => {
    renderCard({ isAdmin: false });
    expect(screen.queryByTestId("edit-link")).not.toBeInTheDocument();
    expect(screen.queryByTestId("archive-button")).not.toBeInTheDocument();
  });

  it("archive button calls DELETE /api/skills/[id]", async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", mockFetch);

    renderCard({ isAdmin: true });
    fireEvent.click(screen.getByTestId("archive-button"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith("/api/skills/skill-1", {
        method: "DELETE",
      });
    });
  });

  it("hides card after successful archive", async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", mockFetch);

    renderCard({ isAdmin: true });
    fireEvent.click(screen.getByTestId("archive-button"));

    await waitFor(() => {
      expect(screen.queryByTestId("skill-card")).not.toBeInTheDocument();
    });
  });

  it("applies correct color style for category badge", () => {
    renderCard();
    const badge = screen.getByTestId("category-badge");
    expect(badge.style.background).toContain("rgba(147");
    expect(badge.style.color).toBe("rgb(147, 51, 234)");
  });

  it("handles non-array tools gracefully", () => {
    renderCard({
      skill: { ...defaultProps.skill, tools: "not-an-array" },
    });
    expect(screen.getByTestId("tool-count")).toHaveTextContent("0 tools");
  });
});
