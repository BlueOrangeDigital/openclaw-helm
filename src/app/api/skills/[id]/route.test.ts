import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    skill: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    agentInstance: { count: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock("@/server/integrations/registry-setup", () => ({
  createDefaultRegistry: () => ({
    listAvailable: () => ["web-research", "apollo", "slack"],
    getAdapter: (name: string) => ({
      getAvailableTools: () =>
        name === "web-research"
          ? [{ name: "search", description: "Search" }]
          : name === "apollo"
            ? [{ name: "searchPeople", description: "Search people" }]
            : [{ name: "postMessage", description: "Post message" }],
    }),
  }),
}));

import { GET, PUT, DELETE } from "./route";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { NextRequest } from "next/server";

const makeContext = (id: string) => ({ params: Promise.resolve({ id }) });

describe("GET /api/skills/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns skill for authenticated user", async () => {
    const skill = { id: "s1", name: "Research", description: "desc", category: "RESEARCH", tools: [], archived: false };
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "VIEWER" } } as never);
    vi.mocked(prisma.skill.findUnique).mockResolvedValue(skill as never);

    const req = new NextRequest("http://localhost:3000/api/skills/s1");
    const res = await GET(req, makeContext("s1"));

    expect(res.status).toBe(200);
  });

  it("returns 404 for archived skill", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "VIEWER" } } as never);
    vi.mocked(prisma.skill.findUnique).mockResolvedValue({ id: "s1", archived: true } as never);

    const req = new NextRequest("http://localhost:3000/api/skills/s1");
    const res = await GET(req, makeContext("s1"));

    expect(res.status).toBe(404);
  });

  it("returns 404 for nonexistent skill", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "VIEWER" } } as never);
    vi.mocked(prisma.skill.findUnique).mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3000/api/skills/nope");
    const res = await GET(req, makeContext("nope"));

    expect(res.status).toBe(404);
  });
});

describe("PUT /api/skills/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("updates skill for admin", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findUnique).mockResolvedValue({ id: "s1", archived: false } as never);
    vi.mocked(prisma.agentInstance.count).mockResolvedValue(0);
    vi.mocked(prisma.skill.update).mockResolvedValue({ id: "s1", name: "Updated" } as never);

    const req = new NextRequest("http://localhost:3000/api/skills/s1", {
      method: "PUT",
      body: JSON.stringify({ name: "Updated" }),
    });
    const res = await PUT(req, makeContext("s1"));

    expect(res.status).toBe(200);
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it("rejects update when active agents exist", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findUnique).mockResolvedValue({ id: "s1", archived: false } as never);
    vi.mocked(prisma.agentInstance.count).mockResolvedValue(2);

    const req = new NextRequest("http://localhost:3000/api/skills/s1", {
      method: "PUT",
      body: JSON.stringify({ name: "Updated" }),
    });
    const res = await PUT(req, makeContext("s1"));

    expect(res.status).toBe(409);
  });
});

describe("DELETE /api/skills/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("soft-deletes skill not referenced by workflows", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findUnique).mockResolvedValue({ id: "s1", name: "Research", archived: false, workflowSkills: [] } as never);
    vi.mocked(prisma.skill.update).mockResolvedValue({} as never);

    const req = new NextRequest("http://localhost:3000/api/skills/s1", { method: "DELETE" });
    const res = await DELETE(req, makeContext("s1"));

    expect(res.status).toBe(200);
    expect(prisma.skill.update).toHaveBeenCalledWith({
      where: { id: "s1" },
      data: { archived: true },
    });
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it("returns 409 when skill is referenced by a workflow", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findUnique).mockResolvedValue({ id: "s1", name: "Research", archived: false, workflowSkills: [{ id: "ws1" }] } as never);

    const req = new NextRequest("http://localhost:3000/api/skills/s1", { method: "DELETE" });
    const res = await DELETE(req, makeContext("s1"));

    expect(res.status).toBe(409);
  });
});
