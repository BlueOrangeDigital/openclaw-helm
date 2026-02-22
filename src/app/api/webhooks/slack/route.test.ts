import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";

const { mockHandleAction } = vi.hoisted(() => ({
  mockHandleAction: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {},
}));

vi.mock("@/server/services/approval", () => ({
  ApprovalService: class {},
}));

vi.mock("@/server/services/agent-lifecycle", () => ({
  AgentLifecycleService: class {},
}));

vi.mock("@/server/integrations/slack/interaction-handler", () => ({
  InteractionHandler: class {
    handleAction = mockHandleAction;
  },
}));

import { POST } from "./route";
import { NextRequest } from "next/server";

const SIGNING_SECRET = "test_signing_secret";
const VALID_TIMESTAMP = () => Math.floor(Date.now() / 1000).toString();

function computeSignature(body: string, timestamp: string): string {
  const sigBaseString = `v0:${timestamp}:${body}`;
  const hmac = crypto.createHmac("sha256", SIGNING_SECRET);
  hmac.update(sigBaseString);
  return `v0=${hmac.digest("hex")}`;
}

function makeRequest(
  body: string,
  headers: Record<string, string> = {},
): NextRequest {
  const timestamp = headers["X-Slack-Request-Timestamp"] ?? VALID_TIMESTAMP();
  const signature =
    headers["X-Slack-Signature"] ?? computeSignature(body, timestamp);

  return new NextRequest("https://example.com/api/webhooks/slack", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "X-Slack-Request-Timestamp": timestamp,
      "X-Slack-Signature": signature,
      ...headers,
    },
  });
}

describe("POST /api/webhooks/slack (interactions)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("SLACK_SIGNING_SECRET", SIGNING_SECRET);
    mockHandleAction.mockResolvedValue({ ok: true });
  });

  it("rejects stale timestamp (>300s) with 401", async () => {
    const staleTimestamp = (Math.floor(Date.now() / 1000) - 400).toString();
    const body = `payload=${encodeURIComponent(JSON.stringify({ type: "block_actions" }))}`;
    const signature = computeSignature(body, staleTimestamp);

    const req = makeRequest(body, {
      "X-Slack-Request-Timestamp": staleTimestamp,
      "X-Slack-Signature": signature,
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/stale/i);
  });

  it("rejects non-numeric timestamp with 401", async () => {
    const body = `payload=${encodeURIComponent(JSON.stringify({ type: "block_actions" }))}`;

    const req = makeRequest(body, {
      "X-Slack-Request-Timestamp": "not-a-number",
      "X-Slack-Signature": "v0=anything",
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/stale/i);
  });

  it("rejects invalid signature with 401", async () => {
    const timestamp = VALID_TIMESTAMP();
    const body = `payload=${encodeURIComponent(JSON.stringify({ type: "block_actions" }))}`;

    const req = makeRequest(body, {
      "X-Slack-Request-Timestamp": timestamp,
      "X-Slack-Signature": "v0=0000000000000000000000000000000000000000000000000000000000000000",
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toMatch(/signature/i);
  });

  it("returns 400 for missing payload", async () => {
    const timestamp = VALID_TIMESTAMP();
    const body = "nopayload=here";
    const signature = computeSignature(body, timestamp);

    const req = makeRequest(body, {
      "X-Slack-Request-Timestamp": timestamp,
      "X-Slack-Signature": signature,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/missing payload/i);
  });

  it("returns 200 and processes valid interaction", async () => {
    const timestamp = VALID_TIMESTAMP();
    const payload = { type: "block_actions", actions: [] };
    const body = `payload=${encodeURIComponent(JSON.stringify(payload))}`;
    const signature = computeSignature(body, timestamp);

    const req = makeRequest(body, {
      "X-Slack-Request-Timestamp": timestamp,
      "X-Slack-Signature": signature,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockHandleAction).toHaveBeenCalledTimes(1);
  });
});
