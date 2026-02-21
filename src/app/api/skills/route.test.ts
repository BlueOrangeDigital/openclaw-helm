import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
  requireRole: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    skill: {
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
    },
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

import { GET, POST } from "./route";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { NextRequest } from "next/server";

describe("GET /api/skills", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns skills list for authenticated user", async () => {
    const skills = [
      { id: "s1", name: "Research", description: "Research things", category: "RESEARCH", tools: ["web-research.search"], archived: false, createdAt: new Date(), updatedAt: new Date() },
    ];
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "VIEWER" } } as never);
    vi.mocked(prisma.skill.findMany).mockResolvedValue(skills as never);
    vi.mocked(prisma.skill.count).mockResolvedValue(1);

    const req = new NextRequest("http://localhost:3000/api/skills");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.total).toBe(1);
    expect(body.data[0].promptTemplate).toBeUndefined();
  });

  it("returns promptTemplate for admin users", async () => {
    const skills = [
      { id: "s1", name: "Research", promptTemplate: "You are a researcher", category: "RESEARCH", tools: [], archived: false },
    ];
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findMany).mockResolvedValue(skills as never);
    vi.mocked(prisma.skill.count).mockResolvedValue(1);

    const req = new NextRequest("http://localhost:3000/api/skills");
    const res = await GET(req);
    const body = await res.json();

    expect(body.data[0].promptTemplate).toBe("You are a researcher");
  });

  it("filters by category", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.findMany).mockResolvedValue([]);
    vi.mocked(prisma.skill.count).mockResolvedValue(0);

    const req = new NextRequest("http://localhost:3000/api/skills?category=RESEARCH");
    await GET(req);

    expect(prisma.skill.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ category: "RESEARCH" }),
      }),
    );
  });
});

describe("POST /api/skills", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a skill for admin", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.count).mockResolvedValue(0);
    const created = { id: "s1", name: "Research", category: "RESEARCH", tools: ["web-research.search"], promptTemplate: "prompt", description: "desc" };
    vi.mocked(prisma.skill.create).mockResolvedValue(created as never);

    const req = new NextRequest("http://localhost:3000/api/skills", {
      method: "POST",
      body: JSON.stringify({
        name: "Research",
        description: "desc",
        category: "RESEARCH",
        tools: ["web-research.search"],
        promptTemplate: "prompt",
      }),
    });
    const res = await POST(req);

    expect(res.status).toBe(201);
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it("rejects invalid input with 400", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);

    const req = new NextRequest("http://localhost:3000/api/skills", {
      method: "POST",
      body: JSON.stringify({ name: "" }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
  });

  it("rejects tools with nonexistent adapter", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.count).mockResolvedValue(0);

    const req = new NextRequest("http://localhost:3000/api/skills", {
      method: "POST",
      body: JSON.stringify({
        name: "Bad Skill",
        description: "desc",
        category: "RESEARCH",
        tools: ["nonexistent.method"],
        promptTemplate: "prompt",
      }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.invalidTools).toContain("nonexistent.method");
  });

  it("rejects tools with nonexistent method on valid adapter", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.count).mockResolvedValue(0);

    const req = new NextRequest("http://localhost:3000/api/skills", {
      method: "POST",
      body: JSON.stringify({
        name: "Bad Method",
        description: "desc",
        category: "RESEARCH",
        tools: ["slack.nonexistentMethod"],
        promptTemplate: "prompt",
      }),
    });
    const res = await POST(req);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.invalidTools).toContain("slack.nonexistentMethod");
  });

  it("rejects skill creation when 100-skill cap reached", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);
    vi.mocked(prisma.skill.count).mockResolvedValue(100);

    const req = new NextRequest("http://localhost:3000/api/skills", {
      method: "POST",
      body: JSON.stringify({
        name: "101st Skill",
        description: "desc",
        category: "RESEARCH",
        tools: ["web-research.search"],
        promptTemplate: "prompt",
      }),
    });
    const res = await POST(req);

    expect(res.status).toBe(409);
  });
});
