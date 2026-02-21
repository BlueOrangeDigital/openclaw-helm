import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    workflowTemplate: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
    skill: { findMany: vi.fn() },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}));

import { GET, POST } from "./route";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { NextRequest } from "next/server";

describe("GET /api/workflows", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns workflow list for authenticated user", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "VIEWER" } } as never);
    vi.mocked(prisma.workflowTemplate.findMany).mockResolvedValue([
      { id: "wf1", name: "ABM BDR", _count: { workflowSkills: 8 }, createdBy: { name: "Admin" } },
    ] as never);
    vi.mocked(prisma.workflowTemplate.count).mockResolvedValue(1);

    const req = new NextRequest("http://localhost:3000/api/workflows");
    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.total).toBe(1);
  });
});

describe("POST /api/workflows", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a workflow for admin", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findMany).mockResolvedValue([{ id: "s1" }, { id: "s2" }] as never);
    const created = { id: "wf1", name: "Test", workflowSkills: [] };
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(prisma as never));
    vi.mocked(prisma.workflowTemplate.create).mockResolvedValue(created as never);

    const req = new NextRequest("http://localhost:3000/api/workflows", {
      method: "POST",
      body: JSON.stringify({
        name: "Test",
        skills: [{ skillId: "s1" }, { skillId: "s2" }],
      }),
    });
    const res = await POST(req);

    expect(res.status).toBe(201);
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it("rejects missing skillIds", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findMany).mockResolvedValue([{ id: "s1" }] as never);

    const req = new NextRequest("http://localhost:3000/api/workflows", {
      method: "POST",
      body: JSON.stringify({
        name: "Test",
        skills: [{ skillId: "s1" }, { skillId: "nonexistent" }],
      }),
    });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.missingIds).toContain("nonexistent");
  });

  it("rejects invalid rejectToSkillId", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findMany).mockResolvedValue([{ id: "s1" }] as never);

    const req = new NextRequest("http://localhost:3000/api/workflows", {
      method: "POST",
      body: JSON.stringify({
        name: "Test",
        skills: [{ skillId: "s1", rejectToSkillId: "not_in_workflow" }],
      }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
  });

  it("rejects invalid input", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);

    const req = new NextRequest("http://localhost:3000/api/workflows", {
      method: "POST",
      body: JSON.stringify({ name: "" }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
  });
});
