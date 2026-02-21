// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";

// Mock next/link
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

// Mock auth
const mockRequireAuth = vi.fn();
vi.mock("@/lib/auth", () => ({
  requireAuth: () => mockRequireAuth(),
}));

// Mock prisma
const mockFindMany = vi.fn();
vi.mock("@/server/db/client", () => ({
  prisma: {
    workflowTemplate: { findMany: (...args: unknown[]) => mockFindMany(...args) },
  },
}));

import WorkflowsPage from "./page";

const mockWorkflows = [
  {
    id: "wf-1",
    name: "ABM Outreach",
    version: 2,
    description: "ABM workflow",
    createdAt: new Date("2026-01-01"),
    createdById: "user-1",
    createdBy: { name: "Alice" },
    _count: { workflowSkills: 3 },
  },
  {
    id: "wf-2",
    name: "Content Pipeline",
    version: 1,
    description: null,
    createdAt: new Date("2026-01-02"),
    createdById: "user-2",
    createdBy: { name: "Bob" },
    _count: { workflowSkills: 5 },
  },
];

beforeEach(() => {
  vi.restoreAllMocks();
  mockRequireAuth.mockResolvedValue({
    user: { id: "user-1", name: "Alice", role: "ADMIN" },
  });
  mockFindMany.mockResolvedValue(mockWorkflows);
});

describe("WorkflowsPage", () => {
  it("renders workflow table with data", async () => {
    const page = await WorkflowsPage();
    render(page);

    expect(screen.getByText("Workflows")).toBeInTheDocument();
    expect(screen.getByText("ABM Outreach")).toBeInTheDocument();
    expect(screen.getByText("Content Pipeline")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("v2")).toBeInTheDocument();
    expect(screen.getByText("v1")).toBeInTheDocument();
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
  });

  it("admin sees Create Workflow button", async () => {
    const page = await WorkflowsPage();
    render(page);

    const createLink = screen.getByText("Create Workflow");
    expect(createLink).toBeInTheDocument();
    expect(createLink.closest("a")).toHaveAttribute(
      "href",
      "/dashboard/workflows/new"
    );
  });

  it("non-admin does not see Create Workflow button", async () => {
    mockRequireAuth.mockResolvedValue({
      user: { id: "user-2", name: "Bob", role: "USER" },
    });

    const page = await WorkflowsPage();
    render(page);

    expect(screen.queryByText("Create Workflow")).not.toBeInTheDocument();
  });

  it("shows empty state when no workflows", async () => {
    mockFindMany.mockResolvedValue([]);

    const page = await WorkflowsPage();
    render(page);

    expect(screen.getByText("No workflows found.")).toBeInTheDocument();
  });

  it("each row has an edit link", async () => {
    const page = await WorkflowsPage();
    render(page);

    const editLinks = screen.getAllByText("Edit");
    expect(editLinks).toHaveLength(2);
    expect(editLinks[0].closest("a")).toHaveAttribute(
      "href",
      "/dashboard/workflows/wf-1/edit"
    );
    expect(editLinks[1].closest("a")).toHaveAttribute(
      "href",
      "/dashboard/workflows/wf-2/edit"
    );
  });
});
