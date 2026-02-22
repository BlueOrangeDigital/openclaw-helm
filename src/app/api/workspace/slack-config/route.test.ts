import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// --- Mocks ---

// Mock auth module
const mockRequireRole = vi.fn();
vi.mock("@/lib/auth", () => ({
  requireRole: (...args: unknown[]) => mockRequireRole(...args),
}));

// Mock prisma
const mockUpsert = vi.fn();
const mockFindFirst = vi.fn();
vi.mock("@/server/db/client", () => ({
  prisma: {
    slackWorkspaceConfig: {
      upsert: (...args: unknown[]) => mockUpsert(...args),
      findFirst: (...args: unknown[]) => mockFindFirst(...args),
    },
  },
}));

// Mock validateSlackConfigToken (extracted for testability)
const mockValidateSlackConfigToken = vi.fn();
vi.mock("./slack-api", () => ({
  validateSlackConfigToken: (...args: unknown[]) =>
    mockValidateSlackConfigToken(...args),
}));

// Mock credential-store
const mockEncrypt = vi.fn();
vi.mock("@/server/integrations/credential-store", () => {
  return {
    CredentialStore: class MockCredentialStore {
      encrypt(...args: unknown[]) {
        return mockEncrypt(...args);
      }
    },
  };
});

// Import after mocks
import { PUT, GET } from "./route";

// --- Helpers ---

function makeRequest(
  method: string,
  body?: Record<string, unknown>,
): NextRequest {
  const url = "http://localhost:3000/api/workspace/slack-config";
  return {
    method,
    json: vi.fn().mockResolvedValue(body ?? {}),
    url,
  } as unknown as NextRequest;
}

const ADMIN_SESSION = {
  user: { id: "user-1", role: "ADMIN", email: "admin@blueorange.digital" },
};

const OWNER_SESSION = {
  user: { id: "user-2", role: "OWNER", email: "owner@blueorange.digital" },
};

// --- Tests ---

describe("PUT /api/workspace/slack-config", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CREDENTIAL_ENCRYPTION_KEY =
      "a".repeat(64);
  });

  it("stores encrypted tokens and returns workspace info for ADMIN", async () => {
    mockRequireRole.mockResolvedValue(ADMIN_SESSION);
    mockValidateSlackConfigToken.mockResolvedValue({
      team_id: "T12345",
      team: "My Workspace",
    });
    mockEncrypt.mockReturnValueOnce("encrypted-config-token");
    mockEncrypt.mockReturnValueOnce("encrypted-refresh-token");
    mockUpsert.mockResolvedValue({
      id: "config-1",
      workspaceId: "T12345",
      workspaceName: "My Workspace",
    });

    const req = makeRequest("PUT", {
      configToken: "xoxe.xoxp-1-abc123",
      refreshToken: "xoxe-1-abc123",
    });

    const response = await PUT(req);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({
      workspaceId: "T12345",
      workspaceName: "My Workspace",
      status: "connected",
    });
    expect(mockRequireRole).toHaveBeenCalledWith("ADMIN");
    expect(mockValidateSlackConfigToken).toHaveBeenCalledWith(
      "xoxe.xoxp-1-abc123",
    );
    expect(mockEncrypt).toHaveBeenCalledTimes(2);
    expect(mockUpsert).toHaveBeenCalledTimes(1);
  });

  it("returns 401 without auth", async () => {
    const authError = new Error("Unauthorized");
    (authError as Error & { status: number }).status = 401;
    mockRequireRole.mockRejectedValue(authError);

    const req = makeRequest("PUT", {
      configToken: "xoxe.xoxp-1-abc123",
      refreshToken: "xoxe-1-abc123",
    });

    const response = await PUT(req);
    expect(response.status).toBe(401);
    const data = await response.json();
    expect(data.error).toBe("Unauthorized");
  });

  it("returns 403 for non-ADMIN role (OWNER)", async () => {
    const authError = new Error("Forbidden");
    (authError as Error & { status: number }).status = 403;
    mockRequireRole.mockRejectedValue(authError);

    const req = makeRequest("PUT", {
      configToken: "xoxe.xoxp-1-abc123",
      refreshToken: "xoxe-1-abc123",
    });

    const response = await PUT(req);
    expect(response.status).toBe(403);
    const data = await response.json();
    expect(data.error).toBe("Forbidden");
  });

  it("returns 400 for invalid tokens (empty configToken)", async () => {
    mockRequireRole.mockResolvedValue(ADMIN_SESSION);

    const req = makeRequest("PUT", {
      configToken: "",
      refreshToken: "xoxe-1-abc123",
    });

    const response = await PUT(req);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe("Validation error");
  });

  it("returns 400 when Slack API rejects the token", async () => {
    mockRequireRole.mockResolvedValue(ADMIN_SESSION);
    mockValidateSlackConfigToken.mockRejectedValue(
      new Error("invalid_auth"),
    );

    const req = makeRequest("PUT", {
      configToken: "xoxe.xoxp-bad-token",
      refreshToken: "xoxe-1-abc123",
    });

    const response = await PUT(req);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe("Slack token validation failed: invalid_auth");
  });

  it("returns 400 with unknown_error when Slack API throws non-Error", async () => {
    mockRequireRole.mockResolvedValue(ADMIN_SESSION);
    mockValidateSlackConfigToken.mockRejectedValue("some string error");

    const req = makeRequest("PUT", {
      configToken: "xoxe.xoxp-bad-token",
      refreshToken: "xoxe-1-abc123",
    });

    const response = await PUT(req);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe("Slack token validation failed: unknown_error");
  });

  it("returns 500 for unexpected errors", async () => {
    mockRequireRole.mockResolvedValue(ADMIN_SESSION);
    mockValidateSlackConfigToken.mockResolvedValue({
      team_id: "T12345",
      team: "My Workspace",
    });
    mockEncrypt.mockReturnValueOnce("encrypted-config-token");
    mockEncrypt.mockReturnValueOnce("encrypted-refresh-token");
    mockUpsert.mockRejectedValue(new TypeError("DB connection failed"));

    const req = makeRequest("PUT", {
      configToken: "xoxe.xoxp-1-abc123",
      refreshToken: "xoxe-1-abc123",
    });

    const response = await PUT(req);
    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data.error).toBe("Internal server error");
  });
});

describe("GET /api/workspace/slack-config", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns workspace config status when configured", async () => {
    mockRequireRole.mockResolvedValue(ADMIN_SESSION);
    mockFindFirst.mockResolvedValue({
      id: "config-1",
      workspaceId: "T12345",
      workspaceName: "My Workspace",
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-15"),
    });

    const req = makeRequest("GET");

    const response = await GET(req);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({
      status: "connected",
      workspaceId: "T12345",
      workspaceName: "My Workspace",
    });
  });

  it("returns not_configured when no config exists", async () => {
    mockRequireRole.mockResolvedValue(ADMIN_SESSION);
    mockFindFirst.mockResolvedValue(null);

    const req = makeRequest("GET");

    const response = await GET(req);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toEqual({
      status: "not_configured",
    });
  });

  it("returns 401 without auth", async () => {
    const authError = new Error("Unauthorized");
    (authError as Error & { status: number }).status = 401;
    mockRequireRole.mockRejectedValue(authError);

    const req = makeRequest("GET");

    const response = await GET(req);
    expect(response.status).toBe(401);
    const data = await response.json();
    expect(data.error).toBe("Unauthorized");
  });

  it("returns 500 for unexpected errors", async () => {
    mockRequireRole.mockResolvedValue(ADMIN_SESSION);
    mockFindFirst.mockRejectedValue(new TypeError("DB connection failed"));

    const req = makeRequest("GET");

    const response = await GET(req);
    expect(response.status).toBe(500);
    const data = await response.json();
    expect(data.error).toBe("Internal server error");
  });
});
