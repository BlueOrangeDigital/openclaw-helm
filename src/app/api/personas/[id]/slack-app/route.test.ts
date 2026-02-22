import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

// ---------- hoisted mocks ----------

const {
  mockRequireAuth,
  mockPrisma,
  mockCreateApp,
  mockGenerateOAuthUrl,
  mockDecrypt,
  mockEncrypt,
} = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockPrisma: {
    persona: { findUnique: vi.fn() },
    slackApp: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    slackWorkspaceConfig: { findFirst: vi.fn() },
  },
  mockCreateApp: vi.fn(),
  mockGenerateOAuthUrl: vi.fn(),
  mockDecrypt: vi.fn((val: string) => val.replace("encrypted:", "")),
  mockEncrypt: vi.fn((val: string) => `encrypted:${val}`),
}));

vi.mock("@/lib/auth", () => ({
  requireAuth: () => mockRequireAuth(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/server/services/slack-manifest", () => ({
  SlackManifestService: class {
    createApp = mockCreateApp;
    generateOAuthUrl = mockGenerateOAuthUrl;
  },
}));

vi.mock("@/server/integrations/credential-store", () => ({
  CredentialStore: class {
    encrypt = mockEncrypt;
    decrypt = mockDecrypt;
  },
}));

vi.mock("node:crypto", () => ({
  randomBytes: vi.fn(() => Buffer.from("abcdef1234567890abcdef1234567890", "hex")),
}));

// ---------- imports (after mocks) ----------

import { GET, POST } from "./route";

// ---------- helpers ----------

const SESSION = {
  user: { id: "user-1", role: "USER", email: "user@blueorange.digital" },
};

const PERSONA = {
  id: "persona-1",
  name: "Test Agent",
  ownerUserId: "user-1",
  avatarUrl: "https://example.com/avatar.png",
  personalityConfig: {},
  slackChannelId: null,
  defaultWorkflowId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const SLACK_APP_PENDING = {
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
  oauthState: "existing-state-hex",
  oauthStateExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
  status: "PENDING_INSTALL",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const SLACK_APP_ACTIVE = {
  ...SLACK_APP_PENDING,
  status: "ACTIVE",
  botToken: "encrypted:xoxb-bot-token",
  botUserId: "U_BOT",
  channelId: "C_CHAN",
  channelName: "test-agent",
};

function makeRequest(method: string, url: string): NextRequest {
  return new NextRequest(new URL(url, "http://localhost:3000"), { method });
}

const BASE_URL = "https://app.example.com";
let originalEnv: string | undefined;

// ---------- setup ----------

beforeEach(() => {
  vi.clearAllMocks();
  mockRequireAuth.mockResolvedValue(SESSION);
  originalEnv = process.env.NEXT_PUBLIC_APP_URL;
  process.env.NEXT_PUBLIC_APP_URL = BASE_URL;
});

afterEach(() => {
  process.env.NEXT_PUBLIC_APP_URL = originalEnv;
});

// ---------- tests ----------

describe("POST /api/personas/[id]/slack-app", () => {
  it("creates Slack app, generates OAuth state, returns OAuth URL + status", async () => {
    mockPrisma.persona.findUnique.mockResolvedValue(PERSONA);
    mockPrisma.slackApp.findUnique.mockResolvedValue(null);
    mockPrisma.slackWorkspaceConfig.findFirst.mockResolvedValue({ id: "wsc-1" });

    const createdApp = {
      ...SLACK_APP_PENDING,
      oauthState: null,
      oauthStateExpiresAt: null,
    };
    mockCreateApp.mockResolvedValue(createdApp);

    const updatedApp = {
      ...createdApp,
      oauthState: "abcdef1234567890abcdef1234567890",
      oauthStateExpiresAt: expect.any(Date),
    };
    mockPrisma.slackApp.update.mockResolvedValue(updatedApp);

    mockGenerateOAuthUrl.mockReturnValue(
      "https://slack.com/oauth/v2/authorize?client_id=client-id-123&state=abcdef1234567890abcdef1234567890",
    );

    const req = makeRequest("POST", "/api/personas/persona-1/slack-app");
    const res = await POST(req, { params: Promise.resolve({ id: "persona-1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.oauthUrl).toContain("https://slack.com/oauth/v2/authorize");
    expect(body.status).toBe("PENDING_INSTALL");
    expect(mockCreateApp).toHaveBeenCalledWith(
      expect.objectContaining({ id: "persona-1", name: "Test Agent" }),
    );
    expect(mockPrisma.slackApp.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: createdApp.id },
        data: expect.objectContaining({
          oauthState: "abcdef1234567890abcdef1234567890",
        }),
      }),
    );
  });

  it("returns 403 for non-owned persona", async () => {
    const otherSession = {
      user: { id: "other-user", role: "USER", email: "other@blueorange.digital" },
    };
    mockRequireAuth.mockResolvedValue(otherSession);
    mockPrisma.persona.findUnique.mockResolvedValue(PERSONA);

    const req = makeRequest("POST", "/api/personas/persona-1/slack-app");
    const res = await POST(req, { params: Promise.resolve({ id: "persona-1" }) });

    expect(res.status).toBe(403);
  });

  it("returns 404 for non-existent persona", async () => {
    mockPrisma.persona.findUnique.mockResolvedValue(null);

    const req = makeRequest("POST", "/api/personas/nonexistent/slack-app");
    const res = await POST(req, { params: Promise.resolve({ id: "nonexistent" }) });

    expect(res.status).toBe(404);
  });

  it("returns 400 when workspace config not set up", async () => {
    mockPrisma.persona.findUnique.mockResolvedValue(PERSONA);
    mockPrisma.slackApp.findUnique.mockResolvedValue(null);
    mockPrisma.slackWorkspaceConfig.findFirst.mockResolvedValue(null);

    const req = makeRequest("POST", "/api/personas/persona-1/slack-app");
    const res = await POST(req, { params: Promise.resolve({ id: "persona-1" }) });

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/workspace/i);
  });

  it("returns 409 when SlackApp already exists (ACTIVE)", async () => {
    mockPrisma.persona.findUnique.mockResolvedValue(PERSONA);
    mockPrisma.slackApp.findUnique.mockResolvedValue(SLACK_APP_ACTIVE);

    const req = makeRequest("POST", "/api/personas/persona-1/slack-app");
    const res = await POST(req, { params: Promise.resolve({ id: "persona-1" }) });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toMatch(/already/i);
  });

  it("returns existing OAuth URL when SlackApp exists (PENDING_INSTALL)", async () => {
    mockPrisma.persona.findUnique.mockResolvedValue(PERSONA);
    mockPrisma.slackApp.findUnique.mockResolvedValue(SLACK_APP_PENDING);
    mockGenerateOAuthUrl.mockReturnValue(
      "https://slack.com/oauth/v2/authorize?client_id=client-id-123&state=existing-state-hex",
    );

    const req = makeRequest("POST", "/api/personas/persona-1/slack-app");
    const res = await POST(req, { params: Promise.resolve({ id: "persona-1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.oauthUrl).toContain("https://slack.com/oauth/v2/authorize");
    expect(body.status).toBe("PENDING_INSTALL");
    expect(mockCreateApp).not.toHaveBeenCalled();
  });

  it("returns 401 when not authenticated", async () => {
    const authError = new Error("Unauthorized") as Error & { status: number };
    authError.status = 401;
    mockRequireAuth.mockRejectedValue(authError);

    const req = makeRequest("POST", "/api/personas/persona-1/slack-app");
    const res = await POST(req, { params: Promise.resolve({ id: "persona-1" }) });

    expect(res.status).toBe(401);
  });
});

describe("GET /api/personas/[id]/slack-app", () => {
  it("returns current SlackApp status when it exists", async () => {
    mockPrisma.persona.findUnique.mockResolvedValue(PERSONA);
    mockPrisma.slackApp.findUnique.mockResolvedValue(SLACK_APP_ACTIVE);

    const req = makeRequest("GET", "/api/personas/persona-1/slack-app");
    const res = await GET(req, { params: Promise.resolve({ id: "persona-1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("ACTIVE");
    expect(body.slackAppId).toBe("A_APP_1");
  });

  it("returns null when no SlackApp exists", async () => {
    mockPrisma.persona.findUnique.mockResolvedValue(PERSONA);
    mockPrisma.slackApp.findUnique.mockResolvedValue(null);

    const req = makeRequest("GET", "/api/personas/persona-1/slack-app");
    const res = await GET(req, { params: Promise.resolve({ id: "persona-1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.slackApp).toBeNull();
  });

  it("returns 403 for non-owned persona", async () => {
    const otherSession = {
      user: { id: "other-user", role: "USER", email: "other@blueorange.digital" },
    };
    mockRequireAuth.mockResolvedValue(otherSession);
    mockPrisma.persona.findUnique.mockResolvedValue(PERSONA);

    const req = makeRequest("GET", "/api/personas/persona-1/slack-app");
    const res = await GET(req, { params: Promise.resolve({ id: "persona-1" }) });

    expect(res.status).toBe(403);
  });

  it("returns 404 for non-existent persona", async () => {
    mockPrisma.persona.findUnique.mockResolvedValue(null);

    const req = makeRequest("GET", "/api/personas/nonexistent/slack-app");
    const res = await GET(req, { params: Promise.resolve({ id: "nonexistent" }) });

    expect(res.status).toBe(404);
  });
});
