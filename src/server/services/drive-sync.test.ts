import { describe, it, expect, vi, beforeEach } from "vitest";
import { DriveSyncService, categoriseError } from "./drive-sync";
import type { PrismaClient, DriveSyncConfig, KnowledgeDocument } from "@prisma/client";
import type { DriveApiClient, DriveFile } from "../integrations/google/drive-api-client";
import type { GoogleOAuthClient } from "../integrations/google/google-oauth-client";

const makeConfig = (
  overrides: Partial<DriveSyncConfig> = {},
): DriveSyncConfig => ({
  id: "config_1",
  personaId: "persona_1",
  driveFolderId: "folder_abc",
  driveFolderName: "My Folder",
  syncIntervalMin: 360,
  enabled: true,
  lastSyncedAt: null,
  syncLockedAt: null,
  lastError: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const makeDriveFile = (
  overrides: Partial<DriveFile> = {},
): DriveFile => ({
  id: "drive_file_1",
  name: "doc.txt",
  mimeType: "text/plain",
  modifiedTime: "2026-02-21T10:00:00Z",
  size: "1024",
  ...overrides,
});

const mockPrisma = {
  driveSyncConfig: {
    findUniqueOrThrow: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
  },
  knowledgeDocument: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
  },
  account: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  persona: {
    findUniqueOrThrow: vi.fn(),
  },
  auditLog: {
    create: vi.fn(),
  },
} as unknown as PrismaClient;

const mockDriveClient: DriveApiClient = {
  listFiles: vi.fn(),
  exportFile: vi.fn(),
  downloadFile: vi.fn(),
};

const mockOAuthClient: GoogleOAuthClient = {
  refreshAccessToken: vi.fn(),
};

describe("DriveSyncService", () => {
  let service: DriveSyncService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new DriveSyncService(mockPrisma, mockDriveClient, mockOAuthClient);
  });

  describe("categoriseError", () => {
    it("returns PERMISSION_DENIED for 403", () => {
      expect(categoriseError(new Error("Drive API error: 403"))).toBe("PERMISSION_DENIED");
    });

    it("returns RATE_LIMITED for 429", () => {
      expect(categoriseError(new Error("Drive API error: 429"))).toBe("RATE_LIMITED");
    });

    it("returns TOKEN_EXPIRED for 401", () => {
      expect(categoriseError(new Error("Drive API error: 401"))).toBe("TOKEN_EXPIRED");
    });

    it("returns TOKEN_EXPIRED for refresh failure", () => {
      expect(categoriseError(new Error("Token refresh failed: 400"))).toBe("TOKEN_EXPIRED");
    });

    it("returns TOKEN_EXPIRED for missing OAuth token", () => {
      expect(categoriseError(new Error("No Google OAuth token found"))).toBe("TOKEN_EXPIRED");
    });

    it("returns DOWNLOAD_FAILED for other Drive API errors", () => {
      expect(categoriseError(new Error("Drive API error: 500"))).toBe("DOWNLOAD_FAILED");
    });

    it("returns SYNC_ERROR for unknown errors", () => {
      expect(categoriseError(new Error("something unexpected"))).toBe("SYNC_ERROR");
    });

    it("handles non-Error objects", () => {
      expect(categoriseError("string error")).toBe("SYNC_ERROR");
    });
  });

  describe("getAccessToken", () => {
    it("returns existing valid token", async () => {
      const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "valid_token",
        refresh_token: "refresh_123",
        expires_at: futureExpiry,
      });

      const token = await service.getAccessToken("user_1");
      expect(token).toBe("valid_token");
      expect(mockOAuthClient.refreshAccessToken).not.toHaveBeenCalled();
    });

    it("refreshes expired token", async () => {
      const pastExpiry = Math.floor(Date.now() / 1000) - 100;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "old_token",
        refresh_token: "refresh_123",
        expires_at: pastExpiry,
      });
      vi.mocked(mockOAuthClient.refreshAccessToken).mockResolvedValue({
        accessToken: "new_token",
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      });

      const token = await service.getAccessToken("user_1");
      expect(token).toBe("new_token");
      expect(mockOAuthClient.refreshAccessToken).toHaveBeenCalledWith("refresh_123");
      expect(mockPrisma.account.update).toHaveBeenCalledWith({
        where: { id: "acc_1" },
        data: {
          access_token: "new_token",
          expires_at: expect.any(Number),
        },
      });
    });

    it("refreshes when expires_at is null", async () => {
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "token",
        refresh_token: "refresh_123",
        expires_at: null,
      });
      vi.mocked(mockOAuthClient.refreshAccessToken).mockResolvedValue({
        accessToken: "new_token",
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      });

      const token = await service.getAccessToken("user_1");
      expect(token).toBe("new_token");
    });

    it("throws when no Google account found", async () => {
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue(null);

      await expect(service.getAccessToken("user_1")).rejects.toThrow(
        "No Google OAuth token found",
      );
    });

    it("throws when no refresh_token available", async () => {
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: null,
        refresh_token: null,
        expires_at: null,
      });

      await expect(service.getAccessToken("user_1")).rejects.toThrow(
        "No Google OAuth token found",
      );
    });
  });

  describe("computeContentHash", () => {
    it("returns consistent SHA-256 hash", () => {
      const hash1 = service.computeContentHash("hello world");
      const hash2 = service.computeContentHash("hello world");
      expect(hash1).toBe(hash2);
      expect(hash1).toMatch(/^[a-f0-9]{64}$/);
    });

    it("returns different hash for different content", () => {
      const hash1 = service.computeContentHash("hello");
      const hash2 = service.computeContentHash("world");
      expect(hash1).not.toBe(hash2);
    });
  });

  describe("syncFolder", () => {
    const configWithPersona = {
      ...makeConfig(),
      persona: { id: "persona_1", ownerUserId: "user_1" },
    };

    beforeEach(() => {
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(
        configWithPersona,
      );
      const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "valid_token",
        refresh_token: "r",
        expires_at: futureExpiry,
      });
    });

    it("creates new KnowledgeDocument for new text file", async () => {
      const driveFile = makeDriveFile({ mimeType: "text/plain" });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.downloadFile).mockResolvedValue("file content");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue(null);

      await service.syncFolder("config_1");

      expect(mockPrisma.knowledgeDocument.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          personaId: "persona_1",
          title: "doc.txt",
          sourceType: "DRIVE_SYNC",
          driveFileId: "drive_file_1",
          status: "PENDING_REVIEW",
          contentHash: expect.any(String),
        }),
      });
    });

    it("exports Google Docs as text/plain", async () => {
      const driveFile = makeDriveFile({
        mimeType: "application/vnd.google-apps.document",
        name: "My Doc",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.exportFile).mockResolvedValue("exported content");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue(null);

      await service.syncFolder("config_1");

      expect(mockDriveClient.exportFile).toHaveBeenCalledWith(
        "drive_file_1",
        "text/plain",
        "valid_token",
      );
      expect(mockPrisma.knowledgeDocument.create).toHaveBeenCalled();
    });

    it("exports Google Sheets as text/csv", async () => {
      const driveFile = makeDriveFile({
        mimeType: "application/vnd.google-apps.spreadsheet",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.exportFile).mockResolvedValue("a,b,c");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue(null);

      await service.syncFolder("config_1");

      expect(mockDriveClient.exportFile).toHaveBeenCalledWith(
        "drive_file_1",
        "text/csv",
        "valid_token",
      );
    });

    it("exports Google Slides as text/plain", async () => {
      const driveFile = makeDriveFile({
        mimeType: "application/vnd.google-apps.presentation",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.exportFile).mockResolvedValue("slide text");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue(null);

      await service.syncFolder("config_1");

      expect(mockDriveClient.exportFile).toHaveBeenCalledWith(
        "drive_file_1",
        "text/plain",
        "valid_token",
      );
    });

    it("skips unsupported MIME types", async () => {
      const driveFile = makeDriveFile({ mimeType: "application/pdf" });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);

      await service.syncFolder("config_1");

      expect(mockDriveClient.downloadFile).not.toHaveBeenCalled();
      expect(mockDriveClient.exportFile).not.toHaveBeenCalled();
      expect(mockPrisma.knowledgeDocument.create).not.toHaveBeenCalled();
    });

    it("skips files exceeding 50MB", async () => {
      const driveFile = makeDriveFile({ size: String(51 * 1024 * 1024) });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);

      const result = await service.syncFolder("config_1");

      expect(mockDriveClient.downloadFile).not.toHaveBeenCalled();
      expect(result.docsSkipped).toBe(1);
    });

    it("updates existing doc when modifiedTime is newer", async () => {
      const driveFile = makeDriveFile({
        modifiedTime: "2026-02-21T15:00:00Z",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.downloadFile).mockResolvedValue("updated content");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue({
        id: "doc_1",
        lastSyncedAt: new Date("2026-02-21T10:00:00Z"),
        contentHash: "old_hash",
      } as unknown as KnowledgeDocument);

      await service.syncFolder("config_1");

      expect(mockPrisma.knowledgeDocument.update).toHaveBeenCalledWith({
        where: { id: "doc_1" },
        data: expect.objectContaining({
          contentHash: expect.any(String),
          status: "PENDING_REVIEW",
          lastSyncedAt: expect.any(Date),
        }),
      });
    });

    it("skips doc when content hash unchanged after update", async () => {
      const driveFile = makeDriveFile({
        modifiedTime: "2026-02-21T15:00:00Z",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.downloadFile).mockResolvedValue("same content");
      const hash = service.computeContentHash("same content");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue({
        id: "doc_1",
        lastSyncedAt: new Date("2026-02-21T10:00:00Z"),
        contentHash: hash,
      } as unknown as KnowledgeDocument);

      const result = await service.syncFolder("config_1");

      expect(mockPrisma.knowledgeDocument.update).not.toHaveBeenCalled();
      expect(result.docsSkipped).toBe(1);
    });

    it("skips doc when modifiedTime is not newer", async () => {
      const driveFile = makeDriveFile({
        modifiedTime: "2026-02-21T08:00:00Z",
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue({
        id: "doc_1",
        lastSyncedAt: new Date("2026-02-21T10:00:00Z"),
        contentHash: "hash",
      } as unknown as KnowledgeDocument);

      await service.syncFolder("config_1");

      expect(mockDriveClient.downloadFile).not.toHaveBeenCalled();
      expect(mockPrisma.knowledgeDocument.update).not.toHaveBeenCalled();
    });

    it("skips config when syncLockedAt is recent", async () => {
      const lockedConfig = {
        ...configWithPersona,
        syncLockedAt: new Date(Date.now() - 10 * 60 * 1000), // 10 min ago
      };
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(
        lockedConfig,
      );

      const result = await service.syncFolder("config_1");

      expect(result.skipped).toBe(true);
      expect(mockDriveClient.listFiles).not.toHaveBeenCalled();
    });

    it("updates lastSyncedAt and clears lock on success", async () => {
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([]);

      await service.syncFolder("config_1");

      expect(mockPrisma.driveSyncConfig.update).toHaveBeenCalledWith({
        where: { id: "config_1" },
        data: expect.objectContaining({
          lastSyncedAt: expect.any(Date),
          syncLockedAt: null,
          lastError: null,
        }),
      });
    });

    it("sets categorised error and clears lock on failure", async () => {
      vi.mocked(mockDriveClient.listFiles).mockRejectedValue(
        new Error("Drive API error: 403"),
      );

      await service.syncFolder("config_1");

      expect(mockPrisma.driveSyncConfig.update).toHaveBeenCalledWith({
        where: { id: "config_1" },
        data: expect.objectContaining({
          lastError: "PERMISSION_DENIED",
          syncLockedAt: null,
        }),
      });
    });

    it("disables config on 403 PERMISSION_DENIED", async () => {
      vi.mocked(mockDriveClient.listFiles).mockRejectedValue(
        new Error("Drive API error: 403"),
      );

      await service.syncFolder("config_1");

      expect(mockPrisma.driveSyncConfig.update).toHaveBeenCalledWith({
        where: { id: "config_1" },
        data: expect.objectContaining({
          lastError: "PERMISSION_DENIED",
          enabled: false,
          syncLockedAt: null,
        }),
      });
    });

    it("writes audit log on successful sync", async () => {
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([]);

      await service.syncFolder("config_1");

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorType: "SYSTEM",
          actorId: "system",
          action: "DRIVE_SYNC_RUN",
          resourceType: "DriveSyncConfig",
          resourceId: "config_1",
          outcome: "SUCCESS",
        }),
      });
    });

    it("writes audit log on failed sync", async () => {
      vi.mocked(mockDriveClient.listFiles).mockRejectedValue(
        new Error("Drive API error: 429"),
      );

      await service.syncFolder("config_1");

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "DRIVE_SYNC_FAILED",
          outcome: "FAILURE",
        }),
      });
    });

    it("writes DRIVE_SYNC_DOC_INGESTED audit for new docs", async () => {
      const driveFile = makeDriveFile();
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([driveFile]);
      vi.mocked(mockDriveClient.downloadFile).mockResolvedValue("content");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue(null);

      await service.syncFolder("config_1");

      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "DRIVE_SYNC_DOC_INGESTED",
          resourceType: "KnowledgeDocument",
        }),
      });
    });

    it("isolates per-file errors and continues processing", async () => {
      const goodFile = makeDriveFile({ id: "good_1", name: "good.txt" });
      const badFile = makeDriveFile({ id: "bad_1", name: "bad.txt" });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([badFile, goodFile]);
      vi.mocked(mockDriveClient.downloadFile)
        .mockRejectedValueOnce(new Error("Drive API error: 500"))
        .mockResolvedValueOnce("good content");
      vi.mocked(mockPrisma.knowledgeDocument.findFirst).mockResolvedValue(null);

      const result = await service.syncFolder("config_1");

      expect(result.docsCreated).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain("bad.txt");
    });
  });

  describe("syncAllDue", () => {
    it("filters to due configs and syncs them", async () => {
      const dueConfig = {
        ...makeConfig({ id: "c1", lastSyncedAt: new Date(Date.now() - 7 * 60 * 60 * 1000) }),
        persona: { id: "p1", ownerUserId: "u1" },
      };
      const notDueConfig = {
        ...makeConfig({ id: "c2", lastSyncedAt: new Date(Date.now() - 1 * 60 * 60 * 1000) }),
        persona: { id: "p2", ownerUserId: "u2" },
      };
      vi.mocked(mockPrisma.driveSyncConfig.findMany).mockResolvedValue([
        dueConfig,
        notDueConfig,
      ]);

      // For the due config's sync
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(dueConfig);
      const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "token",
        refresh_token: "r",
        expires_at: futureExpiry,
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([]);

      const results = await service.syncAllDue();

      // Only the due config should be synced (c1 is 7h old, interval is 6h)
      // c2 is 1h old, interval is 6h — not due
      expect(results.length).toBe(1);
    });

    it("includes configs with null lastSyncedAt", async () => {
      const neverSynced = {
        ...makeConfig({ id: "c1", lastSyncedAt: null }),
        persona: { id: "p1", ownerUserId: "u1" },
      };
      vi.mocked(mockPrisma.driveSyncConfig.findMany).mockResolvedValue([neverSynced]);
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(neverSynced);
      const futureExpiry = Math.floor(Date.now() / 1000) + 3600;
      vi.mocked(mockPrisma.account.findFirst).mockResolvedValue({
        id: "acc_1",
        access_token: "token",
        refresh_token: "r",
        expires_at: futureExpiry,
      });
      vi.mocked(mockDriveClient.listFiles).mockResolvedValue([]);

      const results = await service.syncAllDue();
      expect(results.length).toBe(1);
    });
  });

  describe("createConfig", () => {
    it("creates a config and writes audit log", async () => {
      vi.mocked(mockPrisma.driveSyncConfig.count).mockResolvedValue(0);
      vi.mocked(mockPrisma.driveSyncConfig.create).mockResolvedValue(makeConfig());

      const result = await service.createConfig(
        {
          personaId: "persona_1",
          driveFolderId: "folder_abc",
          driveFolderName: "My Folder",
          syncIntervalMin: 360,
        },
        "user_1",
      );

      expect(result.id).toBe("config_1");
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "DRIVE_SYNC_CONFIG_CREATED",
          actorType: "USER",
          actorId: "user_1",
        }),
      });
    });

    it("throws when persona has 10+ configs", async () => {
      vi.mocked(mockPrisma.driveSyncConfig.count).mockResolvedValue(10);

      await expect(
        service.createConfig(
          { personaId: "p1", driveFolderId: "f1", syncIntervalMin: 360 },
          "user_1",
        ),
      ).rejects.toThrow("Maximum 10 sync configs per persona");
    });
  });

  describe("updateConfig", () => {
    it("updates config and writes audit log", async () => {
      vi.mocked(mockPrisma.driveSyncConfig.update).mockResolvedValue(
        makeConfig({ enabled: false }),
      );

      const result = await service.updateConfig(
        "config_1",
        { enabled: false },
        "user_1",
      );

      expect(result.enabled).toBe(false);
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "DRIVE_SYNC_CONFIG_UPDATED",
          actorId: "user_1",
        }),
      });
    });
  });

  describe("deleteConfig", () => {
    it("deletes config and writes audit log", async () => {
      vi.mocked(mockPrisma.driveSyncConfig.delete).mockResolvedValue(makeConfig());

      await service.deleteConfig("config_1", "user_1");

      expect(mockPrisma.driveSyncConfig.delete).toHaveBeenCalledWith({
        where: { id: "config_1" },
      });
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "DRIVE_SYNC_CONFIG_DELETED",
        }),
      });
    });
  });

  describe("getConfigsByPersona", () => {
    it("returns configs ordered by createdAt desc", async () => {
      const configs = [makeConfig({ id: "c1" }), makeConfig({ id: "c2" })];
      vi.mocked(mockPrisma.driveSyncConfig.findMany).mockResolvedValue(configs);

      const result = await service.getConfigsByPersona("persona_1");

      expect(result).toEqual(configs);
      expect(mockPrisma.driveSyncConfig.findMany).toHaveBeenCalledWith({
        where: { personaId: "persona_1" },
        orderBy: { createdAt: "desc" },
      });
    });
  });

  describe("getConfigStatus", () => {
    it("returns sync status with document counts", async () => {
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(
        makeConfig({ lastSyncedAt: new Date("2026-02-21T10:00:00Z") }),
      );
      vi.mocked(mockPrisma.knowledgeDocument.count)
        .mockResolvedValueOnce(5)   // total docs
        .mockResolvedValueOnce(2);  // pending

      const status = await service.getConfigStatus("config_1");

      expect(status.configId).toBe("config_1");
      expect(status.documentCount).toBe(5);
      expect(status.pendingApproval).toBe(2);
      expect(status.enabled).toBe(true);
      expect(status.syncInProgress).toBe(false);
    });

    it("reports syncInProgress when lock is recent", async () => {
      vi.mocked(mockPrisma.driveSyncConfig.findUniqueOrThrow).mockResolvedValue(
        makeConfig({ syncLockedAt: new Date(Date.now() - 5 * 60 * 1000) }),
      );
      vi.mocked(mockPrisma.knowledgeDocument.count).mockResolvedValue(0);

      const status = await service.getConfigStatus("config_1");

      expect(status.syncInProgress).toBe(true);
    });
  });
});
