import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Mock auth
vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn(),
}));

// Mock prisma
vi.mock("@/server/db/client", () => ({
  prisma: {},
}));

// Mock CredentialStore
const mockStore = vi.fn().mockResolvedValue(undefined);
vi.mock("@/server/integrations/credential-store", () => {
  return {
    CredentialStore: class MockCredentialStore {
      store = mockStore;
    },
  };
});

import { PUT } from "./route";
import { requireAuth } from "@/lib/auth";

const mockRequireAuth = vi.mocked(requireAuth);

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/integrations/slack/credentials", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function makeParams(name: string): { params: Promise<{ name: string }> } {
  return { params: Promise.resolve({ name }) };
}

describe("PUT /api/integrations/[name]/credentials", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CREDENTIAL_ENCRYPTION_KEY =
      "a]".repeat(0) +
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    mockRequireAuth.mockResolvedValue({
      user: { id: "user-1", role: "USER", name: "Test", email: "t@test.com" },
      expires: "2099-01-01",
    });
  });

  it("saves credentials for valid integration and returns name + status", async () => {
    const response = await PUT(
      makeRequest({ botToken: "xoxb-test-token" }),
      makeParams("slack"),
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ name: "slack", status: "NOT_CONFIGURED" });
    expect(mockStore).toHaveBeenCalledWith("user-1", "slack", {
      botToken: "xoxb-test-token",
    });
  });

  it("saves credentials when wrapped in credentials key (UI format)", async () => {
    const response = await PUT(
      makeRequest({ credentials: { botToken: "xoxb-wrapped-token" } }),
      makeParams("slack"),
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ name: "slack", status: "NOT_CONFIGURED" });
    expect(mockStore).toHaveBeenCalledWith("user-1", "slack", {
      botToken: "xoxb-wrapped-token",
    });
  });

  it("returns 400 for invalid integration name", async () => {
    const response = await PUT(
      makeRequest({ apiKey: "key" }),
      makeParams("not-real"),
    );

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe("Invalid integration name");
  });

  it("returns 400 for Google integration (google)", async () => {
    const response = await PUT(
      makeRequest({}),
      makeParams("google"),
    );

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe(
      "Google integrations are configured via OAuth sign-in",
    );
  });

  it("returns 400 for Google integration (google-analytics)", async () => {
    const response = await PUT(
      makeRequest({}),
      makeParams("google-analytics"),
    );

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe(
      "Google integrations are configured via OAuth sign-in",
    );
  });

  it("returns 400 for missing required fields (slack without botToken)", async () => {
    const response = await PUT(
      makeRequest({}),
      makeParams("slack"),
    );

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe("Validation error");
    expect(json.details).toBeDefined();
  });

  it("returns 400 for credential values exceeding max length", async () => {
    const response = await PUT(
      makeRequest({ botToken: "x".repeat(2049) }),
      makeParams("slack"),
    );

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error).toBe("Validation error");
  });

  it("returns 401 when requireAuth throws", async () => {
    const authError = new Error("Unauthorized") as Error & { status: number };
    authError.status = 401;
    mockRequireAuth.mockRejectedValue(authError);

    const response = await PUT(
      makeRequest({ botToken: "xoxb-test" }),
      makeParams("slack"),
    );

    expect(response.status).toBe(401);
    const json = await response.json();
    expect(json.error).toBe("Unauthorized");
  });
});
