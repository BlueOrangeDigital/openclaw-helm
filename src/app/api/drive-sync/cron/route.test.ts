import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/server/db/client", () => ({
  prisma: {},
}));

const mockSyncAllDue = vi.fn().mockResolvedValue([]);

vi.mock("@/server/services/drive-sync", () => ({
  DriveSyncService: class MockDriveSyncService {
    syncAllDue = mockSyncAllDue;
  },
}));
vi.mock("@/server/integrations/google/drive-api-client", () => ({
  DriveApiClientImpl: class MockDriveApiClient {},
}));
vi.mock("@/server/integrations/google/google-oauth-client", () => ({
  GoogleOAuthClientImpl: class MockGoogleOAuthClient {},
}));

import { POST } from "./route";

describe("POST /api/drive-sync/cron", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DRIVE_SYNC_CRON_SECRET", "test_secret_value");
  });

  it("returns 500 when DRIVE_SYNC_CRON_SECRET is not set", async () => {
    vi.stubEnv("DRIVE_SYNC_CRON_SECRET", "");

    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync/cron"),
      {
        method: "POST",
        headers: { Authorization: "Bearer test_secret_value" },
      },
    );
    const res = await POST(req);
    expect(res.status).toBe(500);
  });

  it("returns 401 when bearer token is missing", async () => {
    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync/cron"),
      { method: "POST" },
    );
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 401 when bearer token is wrong", async () => {
    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync/cron"),
      {
        method: "POST",
        headers: { Authorization: "Bearer wrong_token" },
      },
    );
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 401 when bearer token has wrong length", async () => {
    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync/cron"),
      {
        method: "POST",
        headers: { Authorization: "Bearer short" },
      },
    );
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 200 with valid bearer token", async () => {
    mockSyncAllDue.mockResolvedValue([]);

    const req = new NextRequest(
      new URL("http://localhost/api/drive-sync/cron"),
      {
        method: "POST",
        headers: { Authorization: "Bearer test_secret_value" },
      },
    );
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.synced).toBe(0);
  });
});
