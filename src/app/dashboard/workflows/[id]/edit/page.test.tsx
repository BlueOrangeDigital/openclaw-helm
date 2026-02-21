// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import "@testing-library/jest-dom/vitest";

// Mock next/navigation
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  notFound: vi.fn(),
}));

// Mock auth
vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn().mockResolvedValue({
    user: { id: "user-1", name: "Admin", role: "ADMIN" },
  }),
}));

// Mock prisma
const mockFindUnique = vi.fn();
const mockFindMany = vi.fn();
vi.mock("@/server/db/client", () => ({
  prisma: {
    workflowTemplate: { findUnique: (...args: unknown[]) => mockFindUnique(...args) },
    skill: { findMany: (...args: unknown[]) => mockFindMany(...args) },
  },
}));

import EditWorkflowPage from "./page";

const mockWorkflow = {
  id: "wf-1",
  name: "ABM Outreach",
  description: "ABM workflow",
  version: 1,
  workflowSkills: [
    {
      id: "ws-1",
      skillId: "sk-1",
      position: 0,
      skill: { id: "sk-1", name: "Research Leads", category: "RESEARCH" },
    },
    {
      id: "ws-2",
      skillId: "sk-2",
      position: 1,
      skill: { id: "sk-2", name: "Draft Email", category: "OUTREACH" },
    },
  ],
};

const mockAvailableSkills = [
  { id: "sk-1", name: "Research Leads", description: "Find leads", category: "RESEARCH" },
  { id: "sk-2", name: "Draft Email", description: "Write email", category: "OUTREACH" },
  { id: "sk-3", name: "CRM Update", description: "Update CRM", category: "CRM" },
];

beforeEach(() => {
  vi.restoreAllMocks();
  mockFindUnique.mockResolvedValue(mockWorkflow);
  mockFindMany.mockResolvedValue(mockAvailableSkills);
});

describe("EditWorkflowPage", () => {
  it("loads with pre-populated workflow data", async () => {
    const page = await EditWorkflowPage({
      params: Promise.resolve({ id: "wf-1" }),
    });
    render(page);

    expect(screen.getByText("Edit Workflow")).toBeInTheDocument();
    expect(screen.getByDisplayValue("ABM Outreach")).toBeInTheDocument();
    expect(screen.getByDisplayValue("ABM workflow")).toBeInTheDocument();
    expect(screen.getByTestId("pipeline-item-0")).toHaveTextContent(
      "Research Leads"
    );
    expect(screen.getByTestId("pipeline-item-1")).toHaveTextContent(
      "Draft Email"
    );
  });

  it("shows available skills for adding", async () => {
    const page = await EditWorkflowPage({
      params: Promise.resolve({ id: "wf-1" }),
    });
    render(page);

    expect(screen.getByText("Available Skills")).toBeInTheDocument();
    expect(screen.getByText("CRM Update")).toBeInTheDocument();
  });
});
