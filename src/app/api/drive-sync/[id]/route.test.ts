import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("@/server/db/client", () => ({
  prisma: {
    driveSyncConfig: {
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    persona: { findUniqueOrThrow: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { PATCH, DELETE } from "./route";

const mockConfig = {
  id: "cfg_1",
  personaId: "p1",
  driveFolderId: "f1",
  enabled: true,
  syncIntervalMin: 360,
};

const makeParams = (id: string) =>
  ({ params: Promise.resolve({ id }) }) as { params: Promise<{ id: string }> };

describe("PATCH /api/drive-sync/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("updates config for owned persona", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "OWNER" } } as never);
    vi.mocked(prisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue({
      ...mockConfig,
      persona: { ownerUserId: "u1" },
    } as never);
    vi.mocked(prisma.driveSyncConfig.update).mockResolvedValue({
      ...mockConfig,
      enabled: false,
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cfg_1"), {
      method: "PATCH",
      body: JSON.stringify({ enabled: false }),
    });
    const res = await PATCH(req, makeParams("cfg_1"));
    expect(res.status).toBe(200);
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "DRIVE_SYNC_CONFIG_UPDATED" }),
      }),
    );
  });

  it("returns 400 for invalid body", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "OWNER" } } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cfg_1"), {
      method: "PATCH",
      body: JSON.stringify({ syncIntervalMin: 5 }),
    });
    const res = await PATCH(req, makeParams("cfg_1"));
    expect(res.status).toBe(400);
  });

  it("returns 403 for non-owner", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u2", role: "OWNER" } } as never);
    vi.mocked(prisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue({
      ...mockConfig,
      persona: { ownerUserId: "u1" },
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cfg_1"), {
      method: "PATCH",
      body: JSON.stringify({ enabled: false }),
    });
    const res = await PATCH(req, makeParams("cfg_1"));
    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/drive-sync/[id]", () => {
  beforeEach(() => vi.clearAllMocks());

  it("deletes config for owned persona", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "OWNER" } } as never);
    vi.mocked(prisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue({
      ...mockConfig,
      persona: { ownerUserId: "u1" },
    } as never);
    vi.mocked(prisma.driveSyncConfig.delete).mockResolvedValue(mockConfig as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cfg_1"), {
      method: "DELETE",
    });
    const res = await DELETE(req, makeParams("cfg_1"));
    expect(res.status).toBe(200);
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "DRIVE_SYNC_CONFIG_DELETED" }),
      }),
    );
  });

  it("returns 403 for non-owner", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u2", role: "OWNER" } } as never);
    vi.mocked(prisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue({
      ...mockConfig,
      persona: { ownerUserId: "u1" },
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cfg_1"), {
      method: "DELETE",
    });
    const res = await DELETE(req, makeParams("cfg_1"));
    expect(res.status).toBe(403);
  });
});
