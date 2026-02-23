import type { PrismaClient, SlackApp } from "@prisma/client";
import type { CredentialStore } from "../integrations/credential-store";

/** How many minutes before expiry to trigger token rotation. */
const TOKEN_ROTATION_BUFFER_MS = 30 * 60 * 1000; // 30 minutes

/** All bot scopes required by persona apps. */
const BOT_SCOPES = [
  "chat:write",
  "chat:write.customize",
  "chat:write.public",
  "channels:manage",
  "channels:history",
  "channels:read",
  "groups:history",
  "groups:read",
  "im:history",
  "im:read",
  "im:write",
  "reactions:write",
  "reactions:read",
  "users:read",
  "users:read.email",
] as const;

/** Bot events to subscribe to. */
const BOT_EVENTS = [
  "message.channels",
  "message.groups",
  "message.im",
] as const;

interface PersonaInput {
  name: string;
  avatarUrl?: string | null;
}

interface PersonaCreateInput extends PersonaInput {
  id: string;
}

interface OAuthSlackApp {
  clientId: string;
  oauthState: string;
}

export class SlackManifestService {
  constructor(
    private prisma: PrismaClient,
    private credentialStore: CredentialStore,
  ) {}

  /**
   * Builds a Slack app manifest JSON for a persona.
   */
  buildManifest(persona: PersonaInput): Record<string, unknown> {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

    return {
      display_information: {
        name: persona.name,
        description: `Helm AI agent: ${persona.name}`,
        background_color: "#1a1a2e",
        ...(persona.avatarUrl ? { long_description: `Avatar: ${persona.avatarUrl}` } : {}),
      },
      features: {
        bot_user: {
          display_name: persona.name,
          always_online: true,
        },
      },
      oauth_config: {
        scopes: {
          bot: [...BOT_SCOPES],
        },
        redirect_urls: [
          `${appUrl}/api/integrations/slack/oauth/callback`,
        ],
      },
      settings: {
        event_subscriptions: {
          request_url: `${appUrl}/api/webhooks/slack/events`,
          bot_events: [...BOT_EVENTS],
        },
        interactivity: {
          is_enabled: false,
        },
        org_deploy_enabled: false,
        socket_mode_enabled: false,
        token_rotation_enabled: false,
      },
    };
  }

  /**
   * Gets the workspace config token, auto-rotating if near expiry.
   * Throws if no workspace config exists or rotation fails.
   */
  async getConfigToken(): Promise<string> {
    const config = await this.prisma.slackWorkspaceConfig.findFirst();

    if (!config) {
      throw new Error("No Slack workspace config found. An admin must configure the Slack workspace first.");
    }

    const now = Date.now();
    const expiresAt = config.tokenExpiresAt.getTime();

    // If token is still fresh, return it
    if (expiresAt > now + TOKEN_ROTATION_BUFFER_MS) {
      return this.credentialStore.decrypt(config.configToken);
    }

    // Token is near expiry — rotate it
    const refreshToken = this.credentialStore.decrypt(config.refreshToken);
    const response = await fetch("https://slack.com/api/tooling.tokens.rotate", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        refresh_token: refreshToken,
      }).toString(),
    });

    const data = await response.json();

    if (!data.ok) {
      throw new Error(`Token rotation failed: ${data.error}`);
    }

    // Store the rotated tokens
    const newConfigToken = this.credentialStore.encrypt(data.token);
    const newRefreshToken = this.credentialStore.encrypt(data.refresh_token);
    const newExpiresAt = new Date(data.exp * 1000);

    await this.prisma.slackWorkspaceConfig.update({
      where: { id: config.id },
      data: {
        configToken: newConfigToken,
        refreshToken: newRefreshToken,
        tokenExpiresAt: newExpiresAt,
      },
    });

    return data.token as string;
  }

  /**
   * Creates a Slack app for a persona via the Manifest API.
   * Stores the app credentials (encrypted) in the database.
   */
  async createApp(persona: PersonaCreateInput): Promise<SlackApp> {
    const token = await this.getConfigToken();
    const manifest = this.buildManifest(persona);

    const response = await fetch("https://slack.com/api/apps.manifest.create", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ manifest }),
    });

    const data = await response.json();

    if (!data.ok) {
      throw new Error(`Manifest API error: ${data.error}`);
    }

    const slackApp = await this.prisma.slackApp.create({
      data: {
        personaId: persona.id,
        slackAppId: data.app_id,
        clientId: this.credentialStore.encrypt(data.credentials.client_id),
        clientSecret: this.credentialStore.encrypt(data.credentials.client_secret),
        signingSecret: this.credentialStore.encrypt(data.credentials.signing_secret),
        status: "PENDING_INSTALL",
      },
    });

    return slackApp;
  }

  /**
   * Deletes a Slack app via the Manifest API and marks it as DELETED.
   */
  async deleteApp(slackAppId: string): Promise<void> {
    const slackApp = await this.prisma.slackApp.findUnique({
      where: { id: slackAppId },
    });

    if (!slackApp) {
      throw new Error("Slack app not found");
    }

    const token = await this.getConfigToken();

    await fetch("https://slack.com/api/apps.manifest.delete", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ app_id: slackApp.slackAppId }),
    });

    await this.prisma.slackApp.update({
      where: { id: slackAppId },
      data: { status: "DELETED" },
    });
  }

  /**
   * Generates an OAuth authorization URL for a Slack app.
   */
  generateOAuthUrl(slackApp: OAuthSlackApp): string {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
    const scopes = BOT_SCOPES.join(",");

    const params = new URLSearchParams({
      client_id: slackApp.clientId,
      scope: scopes,
      state: slackApp.oauthState,
      redirect_uri: `${appUrl}/api/integrations/slack/oauth/callback`,
    });

    return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
  }
}
