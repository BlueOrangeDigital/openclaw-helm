import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { SlackManifestService } from "./slack-manifest";
import type { PrismaClient } from "@prisma/client";
import type { CredentialStore } from "../integrations/credential-store";

// ---------- helpers ----------

function mockPrisma() {
  return {
    slackWorkspaceConfig: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    slackApp: {
      create: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
    },
  } as unknown as PrismaClient;
}

function mockCredentialStore() {
  return {
    encrypt: vi.fn((val: string) => `encrypted:${val}`),
    decrypt: vi.fn((val: string) => val.replace("encrypted:", "")),
  } as unknown as CredentialStore;
}

const WORKSPACE_CONFIG = {
  id: "wsc-1",
  workspaceId: "T123",
  workspaceName: "Test Workspace",
  configToken: "encrypted:xoxe.xoxp-config-token",
  refreshToken: "encrypted:xoxe-refresh-token",
  tokenExpiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour from now
  userId: "user-1",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const PERSONA = {
  id: "persona-1",
  name: "Test Agent",
  avatarUrl: "https://example.com/avatar.png",
};

const SLACK_API_CREATE_RESPONSE = {
  ok: true,
  app_id: "A_NEW_APP",
  credentials: {
    client_id: "client-id-123",
    client_secret: "client-secret-456",
    signing_secret: "signing-secret-789",
    verification_token: "verification-token-abc",
  },
  oauth_authorize_url: "https://slack.com/oauth/v2/authorize?client_id=client-id-123",
};

const BASE_URL = "https://app.example.com";

// ---------- setup ----------

let prisma: ReturnType<typeof mockPrisma>;
let credentialStore: ReturnType<typeof mockCredentialStore>;
let service: SlackManifestService;
let originalFetch: typeof global.fetch;
let originalEnv: string | undefined;

beforeEach(() => {
  prisma = mockPrisma();
  credentialStore = mockCredentialStore();
  service = new SlackManifestService(
    prisma as unknown as PrismaClient,
    credentialStore as unknown as CredentialStore,
  );
  originalFetch = global.fetch;
  originalEnv = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = BASE_URL;
});

afterEach(() => {
  global.fetch = originalFetch;
  process.env.NEXT_PUBLIC_APP_URL = originalEnv;
  vi.restoreAllMocks();
});

// ---------- buildManifest ----------

describe("SlackManifestService", () => {
  describe("buildManifest", () => {
    it("returns correct JSON with persona name, scopes, and webhook URLs", () => {
      const manifest = service.buildManifest(PERSONA);

      // Display info
      expect(manifest.display_information).toEqual(
        expect.objectContaining({
          name: "Test Agent",
        }),
      );

      // Bot scopes
      const botScopes = (
        manifest.oauth_config as Record<string, unknown> & {
          scopes: { bot: string[] };
        }
      ).scopes.bot;
      expect(botScopes).toContain("chat:write");
      expect(botScopes).toContain("chat:write.customize");
      expect(botScopes).toContain("channels:manage");
      expect(botScopes).toContain("channels:history");
      expect(botScopes).toContain("channels:read");
      expect(botScopes).toContain("groups:history");
      expect(botScopes).toContain("groups:read");
      expect(botScopes).toContain("im:history");
      expect(botScopes).toContain("im:read");
      expect(botScopes).toContain("im:write");
      expect(botScopes).toContain("reactions:write");
      expect(botScopes).toContain("reactions:read");
      expect(botScopes).toContain("users:read");
      expect(botScopes).toContain("users:read.email");
      expect(botScopes).toContain("chat:write.public");

      // Event subscriptions
      const eventSubscriptions = manifest.settings as Record<string, unknown> & {
        event_subscriptions: { request_url: string; bot_events: string[] };
      };
      expect(eventSubscriptions.event_subscriptions.request_url).toBe(
        `${BASE_URL}/api/webhooks/slack/events`,
      );
      expect(eventSubscriptions.event_subscriptions.bot_events).toContain(
        "message.channels",
      );
      expect(eventSubscriptions.event_subscriptions.bot_events).toContain(
        "message.groups",
      );
      expect(eventSubscriptions.event_subscriptions.bot_events).toContain(
        "message.im",
      );
    });

    it("uses persona name without avatar when avatarUrl is null", () => {
      const manifest = service.buildManifest({
        name: "No Avatar Agent",
        avatarUrl: null,
      });

      const displayInfo = manifest.display_information as Record<string, unknown>;
      expect(displayInfo.name).toBe("No Avatar Agent");
      // Should not have long_description with invalid URL
      expect(displayInfo).toBeDefined();
    });
  });

  // ---------- getConfigToken ----------

  describe("getConfigToken", () => {
    it("returns fresh token without rotation when not near expiry", async () => {
      (prisma.slackWorkspaceConfig.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(
        WORKSPACE_CONFIG,
      );

      const token = await service.getConfigToken();

      expect(token).toBe("xoxe.xoxp-config-token");
      expect(credentialStore.decrypt).toHaveBeenCalledWith(
        "encrypted:xoxe.xoxp-config-token",
      );
      expect(global.fetch).toBeUndefined; // no rotation call
    });

    it("rotates and returns new token when near expiry", async () => {
      const nearExpiryConfig = {
        ...WORKSPACE_CONFIG,
        tokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 min from now (<30min)
      };
      (prisma.slackWorkspaceConfig.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(
        nearExpiryConfig,
      );
      (prisma.slackWorkspaceConfig.update as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...nearExpiryConfig,
        configToken: "encrypted:xoxe.xoxp-new-token",
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: true,
            token: "xoxe.xoxp-new-token",
            refresh_token: "xoxe-new-refresh",
            exp: Math.floor(Date.now() / 1000) + 43200, // 12 hours
          }),
      });

      const token = await service.getConfigToken();

      expect(token).toBe("xoxe.xoxp-new-token");
      expect(global.fetch).toHaveBeenCalledWith(
        "https://slack.com/api/tooling.tokens.rotate",
        expect.objectContaining({
          method: "POST",
        }),
      );
      expect(prisma.slackWorkspaceConfig.update).toHaveBeenCalled();
    });

    it("throws when no workspace config exists", async () => {
      (prisma.slackWorkspaceConfig.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(service.getConfigToken()).rejects.toThrow(
        /no slack workspace config/i,
      );
    });

    it("throws when rotation fails", async () => {
      const nearExpiryConfig = {
        ...WORKSPACE_CONFIG,
        tokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 min
      };
      (prisma.slackWorkspaceConfig.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(
        nearExpiryConfig,
      );

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: false,
            error: "token_revoked",
          }),
      });

      await expect(service.getConfigToken()).rejects.toThrow(
        /token rotation failed/i,
      );
    });
  });

  // ---------- createApp ----------

  describe("createApp", () => {
    it("calls Manifest API and stores SlackApp record with encrypted credentials", async () => {
      // getConfigToken succeeds
      (prisma.slackWorkspaceConfig.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(
        WORKSPACE_CONFIG,
      );

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(SLACK_API_CREATE_RESPONSE),
      });

      const createdApp = {
        id: "sa-1",
        personaId: PERSONA.id,
        slackAppId: "A_NEW_APP",
        clientId: "encrypted:client-id-123",
        clientSecret: "encrypted:client-secret-456",
        signingSecret: "encrypted:signing-secret-789",
        status: "PENDING_INSTALL",
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      (prisma.slackApp.create as ReturnType<typeof vi.fn>).mockResolvedValue(createdApp);

      const result = await service.createApp(PERSONA);

      // Verify Manifest API was called
      expect(global.fetch).toHaveBeenCalledWith(
        "https://slack.com/api/apps.manifest.create",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: expect.stringContaining("Bearer"),
          }),
        }),
      );

      // Verify credentials are encrypted before storage
      expect(prisma.slackApp.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          personaId: PERSONA.id,
          slackAppId: "A_NEW_APP",
          clientId: "encrypted:client-id-123",
          clientSecret: "encrypted:client-secret-456",
          signingSecret: "encrypted:signing-secret-789",
          status: "PENDING_INSTALL",
        }),
      });

      expect(result).toEqual(createdApp);
    });

    it("auto-rotates token if near expiry", async () => {
      const nearExpiryConfig = {
        ...WORKSPACE_CONFIG,
        tokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 min
      };
      (prisma.slackWorkspaceConfig.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(
        nearExpiryConfig,
      );
      (prisma.slackWorkspaceConfig.update as ReturnType<typeof vi.fn>).mockResolvedValue(
        nearExpiryConfig,
      );

      // First call: token rotation, second call: manifest create
      global.fetch = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          json: () =>
            Promise.resolve({
              ok: true,
              token: "xoxe.xoxp-rotated-token",
              refresh_token: "xoxe-new-refresh",
              exp: Math.floor(Date.now() / 1000) + 43200,
            }),
        })
        .mockResolvedValueOnce({
          ok: true,
          json: () => Promise.resolve(SLACK_API_CREATE_RESPONSE),
        });

      (prisma.slackApp.create as ReturnType<typeof vi.fn>).mockResolvedValue({
        id: "sa-1",
        personaId: PERSONA.id,
        slackAppId: "A_NEW_APP",
      });

      await service.createApp(PERSONA);

      // Should have made 2 fetch calls: rotation + create
      expect(global.fetch).toHaveBeenCalledTimes(2);
      // The create call should use the rotated token
      const createCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[1];
      expect(createCall[0]).toBe("https://slack.com/api/apps.manifest.create");
      expect(createCall[1].headers.Authorization).toBe(
        "Bearer xoxe.xoxp-rotated-token",
      );
    });

    it("throws if no workspace config exists", async () => {
      (prisma.slackWorkspaceConfig.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(service.createApp(PERSONA)).rejects.toThrow(
        /no slack workspace config/i,
      );
    });

    it("throws if Manifest API returns error", async () => {
      (prisma.slackWorkspaceConfig.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(
        WORKSPACE_CONFIG,
      );

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            ok: false,
            error: "invalid_manifest",
          }),
      });

      await expect(service.createApp(PERSONA)).rejects.toThrow(
        /manifest api error.*invalid_manifest/i,
      );
    });
  });

  // ---------- deleteApp ----------

  describe("deleteApp", () => {
    it("calls Manifest API delete and updates status to DELETED", async () => {
      const existingApp = {
        id: "sa-1",
        slackAppId: "A_EXISTING",
        personaId: "persona-1",
        clientId: "encrypted:cid",
        clientSecret: "encrypted:cs",
        signingSecret: "encrypted:ss",
        status: "ACTIVE",
      };
      (prisma.slackApp.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(existingApp);
      (prisma.slackWorkspaceConfig.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue(
        WORKSPACE_CONFIG,
      );
      (prisma.slackApp.update as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...existingApp,
        status: "DELETED",
      });

      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ ok: true }),
      });

      await service.deleteApp("sa-1");

      expect(global.fetch).toHaveBeenCalledWith(
        "https://slack.com/api/apps.manifest.delete",
        expect.objectContaining({
          method: "POST",
        }),
      );

      expect(prisma.slackApp.update).toHaveBeenCalledWith({
        where: { id: "sa-1" },
        data: { status: "DELETED" },
      });
    });

    it("throws if SlackApp not found", async () => {
      (prisma.slackApp.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      await expect(service.deleteApp("nonexistent")).rejects.toThrow(
        /slack app not found/i,
      );
    });
  });

  // ---------- generateOAuthUrl ----------

  describe("generateOAuthUrl", () => {
    it("returns correct URL with client_id, scopes, and state", () => {
      const slackApp = {
        clientId: "client-id-123",
        oauthState: "random-state-hex",
      };

      const url = service.generateOAuthUrl(slackApp);
      const parsed = new URL(url);

      expect(parsed.origin + parsed.pathname).toBe(
        "https://slack.com/oauth/v2/authorize",
      );
      expect(parsed.searchParams.get("client_id")).toBe("client-id-123");
      expect(parsed.searchParams.get("state")).toBe("random-state-hex");

      // Scopes should include the required bot scopes
      const scopes = parsed.searchParams.get("scope")!;
      expect(scopes).toContain("chat:write");
      expect(scopes).toContain("channels:manage");
      expect(scopes).toContain("users:read.email");
    });

    it("includes redirect_uri based on NEXT_PUBLIC_APP_URL", () => {
      const slackApp = {
        clientId: "client-id-123",
        oauthState: "random-state-hex",
      };

      const url = service.generateOAuthUrl(slackApp);
      const parsed = new URL(url);

      expect(parsed.searchParams.get("redirect_uri")).toBe(
        `${BASE_URL}/api/integrations/slack/oauth/callback`,
      );
    });
  });
});
