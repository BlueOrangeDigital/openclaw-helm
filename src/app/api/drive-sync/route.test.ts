import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
}));
vi.mock("@/server/db/client", () => ({
  prisma: {
    persona: { findUniqueOrThrow: vi.fn() },
    driveSyncConfig: { findMany: vi.fn(), count: vi.fn(), create: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { GET, POST } from "./route";

describe("GET /api/drive-sync", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns configs for persona owned by user", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.persona.findUniqueOrThrow).mockResolvedValue({
      id: "p1",
      ownerUserId: "u1",
    } as never);
    vi.mocked(prisma.driveSyncConfig.findMany).mockResolvedValue([]);

    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync?personaId=p1"),
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
  });

  it("returns 400 without personaId", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync"));
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it("returns 403 for non-owner non-admin", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u2", role: "OWNER" },
    } as never);
    vi.mocked(prisma.persona.findUniqueOrThrow).mockResolvedValue({
      id: "p1",
      ownerUserId: "u1",
    } as never);

    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync?personaId=p1"),
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it("allows admin access to any persona", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);
    vi.mocked(prisma.persona.findUniqueOrThrow).mockResolvedValue({
      id: "p1",
      ownerUserId: "u1",
    } as never);
    vi.mocked(prisma.driveSyncConfig.findMany).mockResolvedValue([]);

    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync?personaId=p1"),
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
  });
});

describe("POST /api/drive-sync", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates sync config for owned persona", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.persona.findUniqueOrThrow).mockResolvedValue({
      id: "p1",
      ownerUserId: "u1",
    } as never);
    vi.mocked(prisma.driveSyncConfig.count).mockResolvedValue(0);
    vi.mocked(prisma.driveSyncConfig.create).mockResolvedValue({
      id: "cfg_1",
      personaId: "p1",
      driveFolderId: "f1",
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync"), {
      method: "POST",
      body: JSON.stringify({
        personaId: "p1",
        driveFolderId: "f1",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
  });

  it("returns 400 for invalid body", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync"), {
      method: "POST",
      body: JSON.stringify({ personaId: "" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 409 when max configs reached", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "u1", role: "OWNER" },
    } as never);
    vi.mocked(prisma.persona.findUniqueOrThrow).mockResolvedValue({
      id: "p1",
      ownerUserId: "u1",
    } as never);
    vi.mocked(prisma.driveSyncConfig.count).mockResolvedValue(10);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync"), {
      method: "POST",
      body: JSON.stringify({
        personaId: "p1",
        driveFolderId: "f1",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
  });
});
