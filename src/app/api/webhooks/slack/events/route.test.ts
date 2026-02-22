import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";

// --- Hoisted mocks (accessible inside vi.mock factories) ---

const { mockAfter, mockFindFirst, mockHandleMessage } = vi.hoisted(() => ({
  mockAfter: vi.fn(),
  mockFindFirst: vi.fn(),
  mockHandleMessage: vi.fn(),
}));

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    after: (cb: () => void) => mockAfter(cb),
  };
});

vi.mock("@/server/db/client", () => ({
  prisma: {
    slackApp: {
      findFirst: mockFindFirst,
    },
  },
}));

vi.mock("@/server/services/slack-event-handler", () => ({
  SlackEventHandler: class {
    handleMessage = mockHandleMessage;
  },
}));

vi.mock("@/server/integrations/credential-store", () => ({
  CredentialStore: class {},
}));

vi.mock("@/server/services/chat-service", () => ({
  ChatService: class {},
}));

// Must import AFTER mocks are set up
import { POST } from "./route";
import { NextRequest } from "next/server";

// --- Helpers ---

const SIGNING_SECRET = "test_signing_secret_value";
const VALID_TIMESTAMP = () => Math.floor(Date.now() / 1000).toString();

function computeSignature(body: string, timestamp: string, secret: string = SIGNING_SECRET): string {
  const sigBaseString = `v0:${timestamp}:${body}`;
  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(sigBaseString);
  return `v0=${hmac.digest("hex")}`;
}

function makeRequest(
  body: string,
  headers: Record<string, string> = {},
): NextRequest {
  const timestamp = headers["x-slack-request-timestamp"] ?? VALID_TIMESTAMP();
  const signature = headers["x-slack-signature"] ?? computeSignature(body, timestamp);

  return new NextRequest("https://example.com/api/webhooks/slack/events", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": signature,
      ...headers,
    },
  });
}

const mockSlackApp = {
  id: "slack-app-1",
  personaId: "persona-1",
  slackAppId: "A123",
  clientId: "client-id",
  clientSecret: "client-secret",
  signingSecret: SIGNING_SECRET,
  botToken: "xoxb-test-token",
  botUserId: "U_BOT",
  channelId: "C123",
  channelName: "general",
  status: "ACTIVE",
  persona: {
    id: "persona-1",
    name: "Test Persona",
    ownerUserId: "user-1",
    personalityConfig: {},
  },
};

function makeEventPayload(overrides: Record<string, unknown> = {}) {
  const eventDefaults = {
    type: "message",
    user: "U_HUMAN",
    text: "Hello bot!",
    channel: "C123",
    ts: "1234567890.123456",
  };
  return {
    type: "event_callback",
    api_app_id: "A123",
    team_id: "T123",
    ...overrides,
    event: {
      ...eventDefaults,
      ...((overrides.event as Record<string, unknown>) ?? {}),
    },
  };
}

describe("POST /api/webhooks/slack/events", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindFirst.mockResolvedValue(mockSlackApp);
  });

  it("returns challenge for url_verification", async () => {
    const body = JSON.stringify({
      type: "url_verification",
      challenge: "test_challenge_value",
    });
    const req = makeRequest(body);

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ challenge: "test_challenge_value" });
  });

  it("rejects stale timestamp (>300s) with 401", async () => {
    const staleTimestamp = (Math.floor(Date.now() / 1000) - 400).toString();
    const body = JSON.stringify(makeEventPayload());
    const signature = computeSignature(body, staleTimestamp);

    const req = makeRequest(body, {
      "x-slack-request-timestamp": staleTimestamp,
      "x-slack-signature": signature,
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/stale/i);
  });

  it("rejects invalid HMAC signature with 401", async () => {
    const body = JSON.stringify(makeEventPayload());
    const timestamp = VALID_TIMESTAMP();

    const req = makeRequest(body, {
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": "v0=invalid_signature_that_is_definitely_wrong_abcdef0123456789abcdef",
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/signature/i);
  });

  it("returns 200 for bot self-messages (no processing)", async () => {
    const body = JSON.stringify(makeEventPayload({ event: { user: "U_BOT" } }));
    const timestamp = VALID_TIMESTAMP();
    const signature = computeSignature(body, timestamp, SIGNING_SECRET);

    const req = makeRequest(body, {
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": signature,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockAfter).not.toHaveBeenCalled();
  });

  it("returns 200 for bot_id messages (no processing)", async () => {
    const body = JSON.stringify(makeEventPayload({ event: { bot_id: "B123", user: "U_OTHER" } }));
    const timestamp = VALID_TIMESTAMP();
    const signature = computeSignature(body, timestamp, SIGNING_SECRET);

    const req = makeRequest(body, {
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": signature,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockAfter).not.toHaveBeenCalled();
  });

  it("returns 200 for retry requests (x-slack-retry-num header)", async () => {
    const body = JSON.stringify(makeEventPayload());
    const timestamp = VALID_TIMESTAMP();
    const signature = computeSignature(body, timestamp, SIGNING_SECRET);

    const req = makeRequest(body, {
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": signature,
      "x-slack-retry-num": "1",
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockAfter).not.toHaveBeenCalled();
  });

  it("returns 200 and processes valid message event", async () => {
    const body = JSON.stringify(makeEventPayload());
    const timestamp = VALID_TIMESTAMP();
    const signature = computeSignature(body, timestamp, SIGNING_SECRET);

    const req = makeRequest(body, {
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": signature,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    // after() should be called with a callback
    expect(mockAfter).toHaveBeenCalledTimes(1);
    expect(typeof mockAfter.mock.calls[0][0]).toBe("function");

    // Execute the after() callback
    const afterCallback = mockAfter.mock.calls[0][0] as () => Promise<void>;
    await afterCallback();

    expect(mockHandleMessage).toHaveBeenCalledTimes(1);
    expect(mockHandleMessage).toHaveBeenCalledWith(
      mockSlackApp,
      expect.objectContaining({
        type: "message",
        user: "U_HUMAN",
        text: "Hello bot!",
        channel: "C123",
      }),
      "T123",
    );
  });

  it("returns 401 for unknown api_app_id", async () => {
    mockFindFirst.mockResolvedValue(null);

    const body = JSON.stringify(makeEventPayload({ api_app_id: "UNKNOWN" }));
    const timestamp = VALID_TIMESTAMP();
    const req = makeRequest(body, {
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": "v0=anything",
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/unknown/i);
  });
});
