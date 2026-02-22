import { createHash } from "node:crypto";
import type { PrismaClient, DriveSyncConfig } from "@prisma/client";
import type {
  DriveApiClient,
  DriveFile,
} from "../integrations/google/drive-api-client";
import type { GoogleOAuthClient } from "../integrations/google/google-oauth-client";

export interface SyncResult {
  configId: string;
  skipped: boolean;
  docsCreated: number;
  docsUpdated: number;
  docsSkipped: number;
  errors: string[];
  error?: string;
}

export interface SyncStatus {
  configId: string;
  enabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  syncInProgress: boolean;
  documentCount: number;
  pendingApproval: number;
}

// MIME types we can handle
const GOOGLE_DOC = "application/vnd.google-apps.document";
const GOOGLE_SHEET = "application/vnd.google-apps.spreadsheet";
const GOOGLE_SLIDES = "application/vnd.google-apps.presentation";
const SUPPORTED_MIME_TYPES = new Set([
  GOOGLE_DOC,
  GOOGLE_SHEET,
  GOOGLE_SLIDES,
  "text/plain",
  "text/markdown",
  "text/csv",
]);

const EXPORT_MIME_MAP: Record<string, string> = {
  [GOOGLE_DOC]: "text/plain",
  [GOOGLE_SHEET]: "text/csv",
  [GOOGLE_SLIDES]: "text/plain",
};

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
const LOCK_TIMEOUT_MS = 30 * 60 * 1000; // 30 min
const MAX_CONFIGS_PER_PERSONA = 10;

export function categoriseError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg.includes("403")) return "PERMISSION_DENIED";
  if (msg.includes("429")) return "RATE_LIMITED";
  if (msg.includes("401")) return "TOKEN_EXPIRED";
  if (msg.includes("Token refresh failed")) return "TOKEN_EXPIRED";
  if (msg.includes("No Google OAuth token")) return "TOKEN_EXPIRED";
  if (msg.includes("Drive API error")) return "DOWNLOAD_FAILED";
  return "SYNC_ERROR";
}

export class DriveSyncService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly driveClient: DriveApiClient,
    private readonly oauthClient: GoogleOAuthClient,
  ) {}

  async getAccessToken(userId: string): Promise<string> {
    const account = await this.prisma.account.findFirst({
      where: { userId, provider: "google" },
    });

    if (!account?.refresh_token) {
      throw new Error("No Google OAuth token found");
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      account.access_token &&
      account.expires_at &&
      account.expires_at > nowSec
    ) {
      return account.access_token;
    }

    // Token expired or missing — refresh
    const refreshed = await this.oauthClient.refreshAccessToken(
      account.refresh_token,
    );
    await this.prisma.account.update({
      where: { id: account.id },
      data: {
        access_token: refreshed.accessToken,
        expires_at: refreshed.expiresAt,
      },
    });
    return refreshed.accessToken;
  }

  computeContentHash(content: string): string {
    return createHash("sha256").update(content).digest("hex");
  }

  async syncFolder(configId: string): Promise<SyncResult> {
    const result: SyncResult = {
      configId,
      skipped: false,
      docsCreated: 0,
      docsUpdated: 0,
      docsSkipped: 0,
      errors: [],
    };

    const config = await this.prisma.driveSyncConfig.findUniqueOrThrow({
      where: { id: configId },
      include: { persona: true },
    });

    // Advisory lock check
    if (
      config.syncLockedAt &&
      Date.now() - config.syncLockedAt.getTime() < LOCK_TIMEOUT_MS
    ) {
      result.skipped = true;
      return result;
    }

    // Acquire advisory lock
    await this.prisma.driveSyncConfig.update({
      where: { id: configId },
      data: { syncLockedAt: new Date() },
    });

    try {
      const accessToken = await this.getAccessToken(
        config.persona.ownerUserId,
      );
      const files = await this.driveClient.listFiles(
        config.driveFolderId,
        accessToken,
      );

      for (const file of files) {
        try {
          await this.processFile(file, config, accessToken, result);
        } catch (fileError) {
          // Per-file error isolation: log and continue
          const errorCode = categoriseError(fileError);
          result.errors.push(`${file.name}: ${errorCode}`);
        }
      }

      // Success — update config
      await this.prisma.driveSyncConfig.update({
        where: { id: configId },
        data: {
          lastSyncedAt: new Date(),
          syncLockedAt: null,
          lastError: null,
        },
      });

      // Audit log for sync run
      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "DRIVE_SYNC_RUN",
          resourceType: "DriveSyncConfig",
          resourceId: configId,
          details: {
            docsCreated: result.docsCreated,
            docsUpdated: result.docsUpdated,
            docsSkipped: result.docsSkipped,
          },
          outcome: "SUCCESS",
        },
      });

      return result;
    } catch (error) {
      const errorCode = categoriseError(error);
      result.error = errorCode;

      // 403 → disable config automatically
      const updateData: Record<string, unknown> = {
        lastError: errorCode,
        syncLockedAt: null,
      };
      if (errorCode === "PERMISSION_DENIED") {
        updateData.enabled = false;
      }

      // Release lock and set error
      await this.prisma.driveSyncConfig.update({
        where: { id: configId },
        data: updateData,
      });

      // Audit log for failure
      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "DRIVE_SYNC_FAILED",
          resourceType: "DriveSyncConfig",
          resourceId: configId,
          details: { error: errorCode },
          outcome: "FAILURE",
        },
      });

      return result;
    }
  }

  private async processFile(
    file: DriveFile,
    config: DriveSyncConfig & { persona: { ownerUserId: string } },
    accessToken: string,
    result: SyncResult,
  ): Promise<void> {
    if (!SUPPORTED_MIME_TYPES.has(file.mimeType)) {
      result.docsSkipped++;
      return;
    }

    if (file.size && parseInt(file.size, 10) > MAX_FILE_SIZE_BYTES) {
      result.docsSkipped++;
      return;
    }

    const existing = await this.prisma.knowledgeDocument.findFirst({
      where: {
        personaId: config.personaId,
        driveFileId: file.id,
      },
    });

    if (existing) {
      // Check if file was modified since last sync
      const fileModified = new Date(file.modifiedTime);
      if (existing.lastSyncedAt && fileModified <= existing.lastSyncedAt) {
        result.docsSkipped++;
        return;
      }

      // File was updated — re-download and update
      const content = await this.downloadContent(file, accessToken);
      const hash = this.computeContentHash(content);

      if (hash === existing.contentHash) {
        result.docsSkipped++;
        return;
      }

      await this.prisma.knowledgeDocument.update({
        where: { id: existing.id },
        data: {
          contentHash: hash,
          status: "PENDING_REVIEW",
          lastSyncedAt: new Date(),
        },
      });
      result.docsUpdated++;
    } else {
      // New file — download and create
      const content = await this.downloadContent(file, accessToken);
      const hash = this.computeContentHash(content);

      await this.prisma.knowledgeDocument.create({
        data: {
          personaId: config.personaId,
          title: file.name,
          sourceType: "DRIVE_SYNC",
          driveFileId: file.id,
          sourceUri: `https://drive.google.com/file/d/${file.id}`,
          contentHash: hash,
          status: "PENDING_REVIEW",
          lastSyncedAt: new Date(),
        },
      });
      result.docsCreated++;

      // Audit log for document ingestion
      await this.prisma.auditLog.create({
        data: {
          actorType: "SYSTEM",
          actorId: "system",
          action: "DRIVE_SYNC_DOC_INGESTED",
          resourceType: "KnowledgeDocument",
          resourceId: file.id,
          details: { fileName: file.name, configId: config.id },
          outcome: "SUCCESS",
        },
      });
    }
  }

  async syncAllDue(): Promise<SyncResult[]> {
    const configs = await this.prisma.driveSyncConfig.findMany({
      where: {
        enabled: true,
        syncLockedAt: null,
      },
      include: { persona: true },
    });

    const now = Date.now();
    const dueConfigs = configs.filter(
      (c) =>
        c.lastSyncedAt === null ||
        c.lastSyncedAt.getTime() + c.syncIntervalMin * 60 * 1000 < now,
    );

    const settled = await Promise.allSettled(
      dueConfigs.map((c) => this.syncFolder(c.id)),
    );

    return settled
      .filter(
        (s): s is PromiseFulfilledResult<SyncResult> => s.status === "fulfilled",
      )
      .map((s) => s.value);
  }

  async createConfig(
    input: {
      personaId: string;
      driveFolderId: string;
      driveFolderName?: string;
      syncIntervalMin: number;
    },
    actorId: string,
  ): Promise<DriveSyncConfig> {
    const count = await this.prisma.driveSyncConfig.count({
      where: { personaId: input.personaId },
    });
    if (count >= MAX_CONFIGS_PER_PERSONA) {
      throw new Error("Maximum 10 sync configs per persona");
    }

    const config = await this.prisma.driveSyncConfig.create({
      data: {
        personaId: input.personaId,
        driveFolderId: input.driveFolderId,
        driveFolderName: input.driveFolderName ?? null,
        syncIntervalMin: input.syncIntervalMin,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId,
        action: "DRIVE_SYNC_CONFIG_CREATED",
        resourceType: "DriveSyncConfig",
        resourceId: config.id,
        details: {
          personaId: input.personaId,
          driveFolderId: input.driveFolderId,
        },
        outcome: "SUCCESS",
      },
    });

    return config;
  }

  async updateConfig(
    id: string,
    input: {
      enabled?: boolean;
      syncIntervalMin?: number;
      driveFolderName?: string;
    },
    actorId: string,
  ): Promise<DriveSyncConfig> {
    const config = await this.prisma.driveSyncConfig.update({
      where: { id },
      data: input,
    });

    await this.prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId,
        action: "DRIVE_SYNC_CONFIG_UPDATED",
        resourceType: "DriveSyncConfig",
        resourceId: id,
        details: input,
        outcome: "SUCCESS",
      },
    });

    return config;
  }

  async deleteConfig(id: string, actorId: string): Promise<void> {
    await this.prisma.driveSyncConfig.delete({ where: { id } });

    await this.prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId,
        action: "DRIVE_SYNC_CONFIG_DELETED",
        resourceType: "DriveSyncConfig",
        resourceId: id,
        details: {},
        outcome: "SUCCESS",
      },
    });
  }

  async getConfigsByPersona(personaId: string): Promise<DriveSyncConfig[]> {
    return this.prisma.driveSyncConfig.findMany({
      where: { personaId },
      orderBy: { createdAt: "desc" },
    });
  }

  async getConfigStatus(id: string): Promise<SyncStatus> {
    const config = await this.prisma.driveSyncConfig.findUniqueOrThrow({
      where: { id },
    });

    const documentCount = await this.prisma.knowledgeDocument.count({
      where: { personaId: config.personaId, sourceType: "DRIVE_SYNC" },
    });

    const pendingApproval = await this.prisma.knowledgeDocument.count({
      where: {
        personaId: config.personaId,
        sourceType: "DRIVE_SYNC",
        status: "PENDING_REVIEW",
      },
    });

    return {
      configId: config.id,
      enabled: config.enabled,
      lastSyncedAt: config.lastSyncedAt?.toISOString() ?? null,
      lastError: config.lastError,
      syncInProgress:
        config.syncLockedAt !== null &&
        Date.now() - config.syncLockedAt.getTime() < LOCK_TIMEOUT_MS,
      documentCount,
      pendingApproval,
    };
  }

  private async downloadContent(
    file: DriveFile,
    accessToken: string,
  ): Promise<string> {
    const exportMime = EXPORT_MIME_MAP[file.mimeType];
    if (exportMime) {
      return this.driveClient.exportFile(file.id, exportMime, accessToken);
    }
    return this.driveClient.downloadFile(file.id, accessToken);
  }
}
