import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("@/server/db/client", () => ({
  prisma: {
    driveSyncConfig: { findUniqueOrThrow: vi.fn() },
    knowledgeDocument: { count: vi.fn() },
  },
}));

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { GET } from "./route";

const makeParams = (id: string) =>
  ({ params: Promise.resolve({ id }) }) as { params: Promise<{ id: string }> };

describe("GET /api/drive-sync/[id]/status", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns sync status for owned config", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "OWNER" } } as never);
    vi.mocked(prisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue({
      id: "cfg_1",
      personaId: "p1",
      enabled: true,
      lastSyncedAt: new Date("2026-02-21T10:00:00Z"),
      lastError: null,
      syncLockedAt: null,
      persona: { ownerUserId: "u1" },
    } as never);
    vi.mocked(prisma.knowledgeDocument.count)
      .mockResolvedValueOnce(5)   // total docs
      .mockResolvedValueOnce(2);  // pending

    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cfg_1/status"));
    const res = await GET(req, makeParams("cfg_1"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.documentCount).toBe(5);
    expect(body.pendingApproval).toBe(2);
    expect(body.enabled).toBe(true);
  });

  it("returns 403 for non-owner", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u2", role: "OWNER" } } as never);
    vi.mocked(prisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue({
      id: "cfg_1",
      persona: { ownerUserId: "u1" },
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cfg_1/status"));
    const res = await GET(req, makeParams("cfg_1"));
    expect(res.status).toBe(403);
  });
});
