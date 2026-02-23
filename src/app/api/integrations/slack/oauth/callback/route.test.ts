import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// ---------- hoisted mocks ----------

const { mockPrisma, mockDecrypt, mockEncrypt } = vi.hoisted(() => ({
  mockPrisma: {
    slackApp: { findFirst: vi.fn(), update: vi.fn() },
    persona: { update: vi.fn() },
  },
  mockDecrypt: vi.fn((val: string) => val.replace("encrypted:", "")),
  mockEncrypt: vi.fn((val: string) => `encrypted:${val}`),
}));

vi.mock("@/server/db/client", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/server/integrations/credential-store", () => ({
  CredentialStore: class {
    encrypt = mockEncrypt;
    decrypt = mockDecrypt;
  },
}));

// ---------- imports (after mocks) ----------

import { GET } from "./route";

// ---------- helpers ----------

let originalFetch: typeof global.fetch;
let originalEnv: string | undefined;

const SLACK_APP = {
  id: "sa-1",
  personaId: "persona-1",
  slackAppId: "A_APP_1",
  clientId: "encrypted:client-id-123",
  clientSecret: "encrypted:client-secret-456",
  signingSecret: "encrypted:signing-secret-789",
  botToken: null,
  botUserId: null,
  channelId: null,
  channelName: null,
  oauthState: "valid-state-hex",
  oauthStateExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
  status: "PENDING_INSTALL",
  createdAt: new Date(),
  updatedAt: new Date(),
  persona: {
    id: "persona-1",
    name: "Test Agent",
    ownerUserId: "user-1",
  },
};

const OAUTH_ACCESS_RESPONSE = {
  ok: true,
  access_token: "xoxb-bot-token-123",
  bot_user_id: "U_BOT_123",
  team: { id: "T_TEAM", name: "Test Workspace" },
};

const CHANNEL_CREATE_RESPONSE = {
  ok: true,
  channel: {
    id: "C_NEW_CHAN",
    name: "test-agent",
  },
};

const CHAT_POST_RESPONSE = {
  ok: true,
  ts: "1234567890.123456",
};

const BASE_URL = "https://app.example.com";

function makeRequest(url: string): NextRequest {
  return new NextRequest(new URL(url, "http://localhost:3000"), { method: "GET" });
}

function mockFetchSequence(responses: Array<{ ok: boolean; json: () => Promise<unknown> }>) {
  let callIndex = 0;
  global.fetch = vi.fn().mockImplementation(() => {
    const response = responses[callIndex];
    callIndex++;
    return Promise.resolve(response);
  });
}

// ---------- setup ----------

beforeEach(() => {
  vi.clearAllMocks();
  originalFetch = global.fetch;
  originalEnv = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = BASE_URL;
});

afterEach(() => {
  global.fetch = originalFetch;
  process.env.NEXT_PUBLIC_APP_URL = originalEnv;
});

// ---------- tests ----------

describe("GET /api/integrations/slack/oauth/callback", () => {
  it("exchanges code for bot token, creates channel, activates app, redirects", async () => {
    mockPrisma.slackApp.findFirst.mockResolvedValue(SLACK_APP);
    mockPrisma.slackApp.update.mockResolvedValue({
      ...SLACK_APP,
      status: "ACTIVE",
      botToken: "encrypted:xoxb-bot-token-123",
      botUserId: "U_BOT_123",
      channelId: "C_NEW_CHAN",
      channelName: "test-agent",
    });
    mockPrisma.persona.update.mockResolvedValue({
      ...SLACK_APP.persona,
      slackChannelId: "C_NEW_CHAN",
    });

    mockFetchSequence([
      { ok: true, json: () => Promise.resolve(OAUTH_ACCESS_RESPONSE) },
      { ok: true, json: () => Promise.resolve(CHANNEL_CREATE_RESPONSE) },
      { ok: true, json: () => Promise.resolve(CHAT_POST_RESPONSE) },
    ]);

    const req = makeRequest(
      "/api/integrations/slack/oauth/callback?code=oauth-code-123&state=valid-state-hex",
    );
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("Location")).toBe(
      `${BASE_URL}/dashboard/personas/persona-1`,
    );

    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    expect(fetchMock.mock.calls[0][0]).toBe("https://slack.com/api/oauth.v2.access");

    expect(mockPrisma.slackApp.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "sa-1" },
        data: expect.objectContaining({
          botToken: "encrypted:xoxb-bot-token-123",
          botUserId: "U_BOT_123",
          channelId: "C_NEW_CHAN",
          channelName: "test-agent",
          status: "ACTIVE",
        }),
      }),
    );

    expect(mockPrisma.persona.update).toHaveBeenCalledWith({
      where: { id: "persona-1" },
      data: { slackChannelId: "C_NEW_CHAN" },
    });
  });

  it("returns 403 for invalid state (no matching SlackApp)", async () => {
    mockPrisma.slackApp.findFirst.mockResolvedValue(null);

    const req = makeRequest(
      "/api/integrations/slack/oauth/callback?code=oauth-code-123&state=invalid-state",
    );
    const res = await GET(req);

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toMatch(/invalid|expired/i);
  });

  it("returns 403 for expired state (>10 min)", async () => {
    const expiredApp = {
      ...SLACK_APP,
      oauthStateExpiresAt: new Date(Date.now() - 60 * 1000),
    };
    mockPrisma.slackApp.findFirst.mockResolvedValue(expiredApp);

    const req = makeRequest(
      "/api/integrations/slack/oauth/callback?code=oauth-code-123&state=valid-state-hex",
    );
    const res = await GET(req);

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toMatch(/expired/i);
  });

  it("returns 500 on Slack API error during token exchange", async () => {
    mockPrisma.slackApp.findFirst.mockResolvedValue(SLACK_APP);

    mockFetchSequence([
      {
        ok: true,
        json: () => Promise.resolve({ ok: false, error: "invalid_code" }),
      },
    ]);

    const req = makeRequest(
      "/api/integrations/slack/oauth/callback?code=bad-code&state=valid-state-hex",
    );
    const res = await GET(req);

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toMatch(/token exchange|invalid_code/i);
  });

  it("handles channel name collision by appending -2", async () => {
    mockPrisma.slackApp.findFirst.mockResolvedValue(SLACK_APP);
    mockPrisma.slackApp.update.mockResolvedValue({
      ...SLACK_APP,
      status: "ACTIVE",
      channelId: "C_NEW_CHAN_2",
      channelName: "test-agent-2",
    });
    mockPrisma.persona.update.mockResolvedValue({
      ...SLACK_APP.persona,
      slackChannelId: "C_NEW_CHAN_2",
    });

    mockFetchSequence([
      { ok: true, json: () => Promise.resolve(OAUTH_ACCESS_RESPONSE) },
      {
        ok: true,
        json: () => Promise.resolve({ ok: false, error: "name_taken" }),
      },
      {
        ok: true,
        json: () =>
          Promise.resolve({
            ok: true,
            channel: { id: "C_NEW_CHAN_2", name: "test-agent-2" },
          }),
      },
      { ok: true, json: () => Promise.resolve(CHAT_POST_RESPONSE) },
    ]);

    const req = makeRequest(
      "/api/integrations/slack/oauth/callback?code=oauth-code-123&state=valid-state-hex",
    );
    const res = await GET(req);

    expect(res.status).toBe(307);

    const fetchMock = global.fetch as ReturnType<typeof vi.fn>;
    const secondCreateCall = fetchMock.mock.calls[2];
    expect(secondCreateCall[0]).toBe("https://slack.com/api/conversations.create");
    const bodyText = secondCreateCall[1].body;
    const bodyParsed = JSON.parse(bodyText) as { name: string };
    expect(bodyParsed.name).toBe("test-agent-2");
  });

  it("returns 400 for missing query params", async () => {
    const req = makeRequest("/api/integrations/slack/oauth/callback");
    const res = await GET(req);

    expect(res.status).toBe(400);
  });

  it("returns 400 for missing code param", async () => {
    const req = makeRequest(
      "/api/integrations/slack/oauth/callback?state=valid-state-hex",
    );
    const res = await GET(req);

    expect(res.status).toBe(400);
  });
});
