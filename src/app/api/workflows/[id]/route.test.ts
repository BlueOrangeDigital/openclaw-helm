import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    workflowTemplate: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    workflowSkill: { deleteMany: vi.fn() },
    skill: { findMany: vi.fn() },
    agentInstance: { count: vi.fn() },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}));

import { GET, PUT } from "./route";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { NextRequest } from "next/server";

const makeContext = (id: string) => ({ params: Promise.resolve({ id }) });

describe("GET /api/workflows/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns workflow with skills", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "VIEWER" } } as never);
    vi.mocked(prisma.workflowTemplate.findUnique).mockResolvedValue({
      id: "wf1",
      name: "ABM BDR",
      workflowSkills: [{ position: 0, skill: { name: "research" } }],
    } as never);

    const req = new NextRequest("http://localhost:3000/api/workflows/wf1");
    const res = await GET(req, makeContext("wf1"));

    expect(res.status).toBe(200);
  });

  it("returns 404 for nonexistent workflow", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "VIEWER" } } as never);
    vi.mocked(prisma.workflowTemplate.findUnique).mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3000/api/workflows/nope");
    const res = await GET(req, makeContext("nope"));

    expect(res.status).toBe(404);
  });
});

describe("PUT /api/workflows/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("replaces workflow skills for admin", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.workflowTemplate.findUnique).mockResolvedValue({ id: "wf1" } as never);
    vi.mocked(prisma.agentInstance.count).mockResolvedValue(0);
    vi.mocked(prisma.skill.findMany).mockResolvedValue([{ id: "s1" }, { id: "s2" }] as never);
    vi.mocked(prisma.$transaction).mockImplementation(async (fn) => fn(prisma as never));
    vi.mocked(prisma.workflowTemplate.update).mockResolvedValue({ id: "wf1", name: "Updated", workflowSkills: [] } as never);

    const req = new NextRequest("http://localhost:3000/api/workflows/wf1", {
      method: "PUT",
      body: JSON.stringify({
        name: "Updated",
        skills: [{ skillId: "s1" }, { skillId: "s2" }],
      }),
    });
    const res = await PUT(req, makeContext("wf1"));

    expect(res.status).toBe(200);
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it("rejects update when agents are running", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.workflowTemplate.findUnique).mockResolvedValue({ id: "wf1" } as never);
    vi.mocked(prisma.agentInstance.count).mockResolvedValue(1);

    const req = new NextRequest("http://localhost:3000/api/workflows/wf1", {
      method: "PUT",
      body: JSON.stringify({
        name: "Updated",
        skills: [{ skillId: "s1" }],
      }),
    });
    const res = await PUT(req, makeContext("wf1"));

    expect(res.status).toBe(409);
  });

  it("returns 404 for nonexistent workflow", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.workflowTemplate.findUnique).mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3000/api/workflows/nope", {
      method: "PUT",
      body: JSON.stringify({
        name: "Updated",
        skills: [{ skillId: "s1" }],
      }),
    });
    const res = await PUT(req, makeContext("nope"));

    expect(res.status).toBe(404);
  });
});
