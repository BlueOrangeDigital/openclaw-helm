import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn() }));
vi.mock("@/server/db/client", () => ({
  prisma: {
    driveSyncConfig: { findUniqueOrThrow: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

const mockSyncFolder = vi.fn().mockResolvedValue({
  configId: "cfg_1",
  skipped: false,
  docsCreated: 0,
  docsUpdated: 0,
  docsSkipped: 0,
  errors: [],
});

vi.mock("@/server/services/drive-sync", () => ({
  DriveSyncService: class MockDriveSyncService {
    syncFolder = mockSyncFolder;
  },
}));
vi.mock("@/server/integrations/google/drive-api-client", () => ({
  DriveApiClientImpl: class MockDriveApiClient {},
}));
vi.mock("@/server/integrations/google/google-oauth-client", () => ({
  GoogleOAuthClientImpl: class MockGoogleOAuthClient {},
}));

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { POST } from "./route";

const makeParams = (id: string) =>
  ({ params: Promise.resolve({ id }) }) as { params: Promise<{ id: string }> };

describe("POST /api/drive-sync/[id]/trigger", () => {
  beforeEach(() => vi.clearAllMocks());

  it("triggers sync for owned config", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u1", role: "OWNER" } } as never);
    vi.mocked(prisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue({
      id: "cfg_1",
      personaId: "p1",
      driveFolderId: "f1",
      enabled: true,
      syncLockedAt: null,
      lastSyncedAt: null,
      persona: { id: "p1", ownerUserId: "u1" },
    } as never);

    mockSyncFolder.mockResolvedValue({
      configId: "cfg_1",
      skipped: false,
      docsCreated: 0,
      docsUpdated: 0,
      docsSkipped: 0,
      errors: [],
    });

    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cfg_1/trigger"), {
      method: "POST",
    });
    const res = await POST(req, makeParams("cfg_1"));
    expect(res.status).toBe(200);
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "DRIVE_SYNC_TRIGGERED" }),
      }),
    );
    expect(mockSyncFolder).toHaveBeenCalledWith("cfg_1");
  });

  it("returns 403 for non-owner", async () => {
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "u2", role: "OWNER" } } as never);
    vi.mocked(prisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue({
      id: "cfg_1",
      persona: { ownerUserId: "u1" },
    } as never);

    const req = new NextRequest(new URL("http://localhost/api/drive-sync/cfg_1/trigger"), {
      method: "POST",
    });
    const res = await POST(req, makeParams("cfg_1"));
    expect(res.status).toBe(403);
  });
});
