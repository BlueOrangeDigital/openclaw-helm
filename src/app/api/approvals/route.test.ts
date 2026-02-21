import { describe, it, expect, vi, beforeEach } from "vitest";
import crypto from "crypto";

// --- Mocks ---

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    approvalRequest: {
      findMany: vi.fn(),
    },
  },
}));

const mockResolve = vi.fn();
const mockFindPending = vi.fn();

vi.mock("@/server/services/approval", () => {
  return {
    ApprovalService: class {
      resolve = mockResolve;
      findPending = mockFindPending;
    },
  };
});

vi.mock("@/server/services/agent-lifecycle", () => {
  return {
    AgentLifecycleService: class {},
  };
});

const mockHandleAction = vi.fn();

vi.mock("@/server/integrations/slack/interaction-handler", () => {
  return {
    InteractionHandler: class {
      handleAction = mockHandleAction;
    },
  };
});

import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { GET } from "./route";
import { PATCH } from "./[id]/route";
import { POST } from "../webhooks/slack/route";

const SIGNING_SECRET = "test-signing-secret";

function makeSlackRequest(payload: Record<string, unknown>) {
  const body = "payload=" + encodeURIComponent(JSON.stringify(payload));
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const sigBase = `v0:${timestamp}:${body}`;
  const hmac = crypto.createHmac("sha256", SIGNING_SECRET);
  hmac.update(sigBase);
  const signature = `v0=${hmac.digest("hex")}`;
  return { body, timestamp, signature };
}

describe("GET /api/approvals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns pending approvals for OWNER user", async () => {
    const pendingApprovals = [
      { id: "apr_1", status: "PENDING", approverUserId: "user_1" },
    ];
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "user_1", name: "Test", email: "test@blueorangedigital.com", role: "OWNER" },
      expires: "",
    });
    mockFindPending.mockResolvedValue(pendingApprovals);

    const response = await GET();
    const data = await response.json();

    expect(data).toEqual(pendingApprovals);
    expect(mockFindPending).toHaveBeenCalledWith("user_1");
  });

  it("returns all pending approvals for ADMIN", async () => {
    const allPending = [
      { id: "apr_1", status: "PENDING", approverUserId: "user_1" },
      { id: "apr_2", status: "PENDING", approverUserId: "user_2" },
    ];
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "admin_1", name: "Admin", email: "admin@blueorangedigital.com", role: "ADMIN" },
      expires: "",
    });
    vi.mocked(prisma.approvalRequest.findMany).mockResolvedValue(allPending as never);

    const response = await GET();
    const data = await response.json();

    expect(data).toEqual(allPending);
    expect(prisma.approvalRequest.findMany).toHaveBeenCalledWith({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
    });
  });

  it("returns 401 when not authenticated", async () => {
    const authError = new Error("Unauthorized") as Error & { status: number };
    authError.status = 401;
    vi.mocked(requireAuth).mockRejectedValue(authError);

    const response = await GET();
    expect(response.status).toBe(401);
  });
});

describe("PATCH /api/approvals/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves approval successfully", async () => {
    const updatedApproval = { id: "apr_1", status: "APPROVED", resolvedById: "user_1" };
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "user_1", name: "Test", email: "test@blueorangedigital.com", role: "OWNER" },
      expires: "",
    });
    mockResolve.mockResolvedValue(updatedApproval);

    const request = new Request("http://localhost/api/approvals/apr_1", {
      method: "PATCH",
      body: JSON.stringify({ status: "APPROVED" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request as never, {
      params: Promise.resolve({ id: "apr_1" }),
    });
    const data = await response.json();

    expect(data).toEqual(updatedApproval);
    expect(mockResolve).toHaveBeenCalledWith("apr_1", "APPROVED", "user_1", false);
  });

  it("returns 403 for unauthorized user", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "user_other", name: "Other", email: "other@blueorangedigital.com", role: "OWNER" },
      expires: "",
    });
    mockResolve.mockRejectedValue(
      new Error("User user_other is not authorized to resolve this approval"),
    );

    const request = new Request("http://localhost/api/approvals/apr_1", {
      method: "PATCH",
      body: JSON.stringify({ status: "APPROVED" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request as never, {
      params: Promise.resolve({ id: "apr_1" }),
    });

    expect(response.status).toBe(403);
  });

  it("returns 400 for invalid status", async () => {
    vi.mocked(requireAuth).mockResolvedValue({
      user: { id: "user_1", name: "Test", email: "test@blueorangedigital.com", role: "OWNER" },
      expires: "",
    });

    const request = new Request("http://localhost/api/approvals/apr_1", {
      method: "PATCH",
      body: JSON.stringify({ status: "INVALID" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request as never, {
      params: Promise.resolve({ id: "apr_1" }),
    });

    expect(response.status).toBe(400);
  });
});

describe("POST /api/webhooks/slack", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SLACK_SIGNING_SECRET = SIGNING_SECRET;
  });

  it("verifies signature and processes interaction", async () => {
    const payload = {
      actions: [{ action_id: "approve_apr-001" }],
      user: { id: "U123" },
    };
    const { body, timestamp, signature } = makeSlackRequest(payload);

    mockHandleAction.mockResolvedValue({ text: "Approved!" });

    const request = new Request("http://localhost/api/webhooks/slack", {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Slack-Request-Timestamp": timestamp,
        "X-Slack-Signature": signature,
      },
    });

    const response = await POST(request as never);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({ text: "Approved!" });
    expect(mockHandleAction).toHaveBeenCalledWith(payload);
  });

  it("returns 401 for invalid signature", async () => {
    const payload = {
      actions: [{ action_id: "approve_apr-001" }],
      user: { id: "U123" },
    };
    const body = "payload=" + encodeURIComponent(JSON.stringify(payload));
    const timestamp = Math.floor(Date.now() / 1000).toString();

    const request = new Request("http://localhost/api/webhooks/slack", {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Slack-Request-Timestamp": timestamp,
        "X-Slack-Signature": "v0=invalidsignature000000000000000000000000000000000000000000000000",
      },
    });

    const response = await POST(request as never);

    expect(response.status).toBe(401);
  });
});
