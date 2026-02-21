import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockFindFirst, mockStore, mockHealthCheck, mockGetAdapter } = vi.hoisted(() => {
  const mockFindFirst = vi.fn().mockResolvedValue(null);
  const mockStore = {
    retrieve: vi.fn(),
    updateStatus: vi.fn().mockResolvedValue(undefined),
  };
  const mockHealthCheck = vi.fn().mockResolvedValue(true);
  const mockGetAdapter = vi.fn().mockReturnValue({
    healthCheck: mockHealthCheck,
  });
  return { mockFindFirst, mockStore, mockHealthCheck, mockGetAdapter };
});

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn().mockResolvedValue({
    user: { id: "user_1", email: "test@test.com", role: "OWNER" },
  }),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    account: { findFirst: mockFindFirst },
  },
}));

vi.mock("@/server/integrations/credential-store", () => ({
  CredentialStore: class {
    retrieve = mockStore.retrieve;
    updateStatus = mockStore.updateStatus;
  },
}));

vi.mock("@/server/integrations/registry-setup", () => ({
  createDefaultRegistry: vi.fn().mockReturnValue({
    getAdapter: mockGetAdapter,
  }),
}));

vi.mock("@slack/web-api", () => ({ WebClient: vi.fn() }));

import { POST } from "./route";

function makeRequest(name: string): [NextRequest, { params: Promise<{ name: string }> }] {
  const req = new NextRequest(
    new URL(`http://localhost/api/integrations/${name}/health`),
    { method: "POST" },
  );
  return [req, { params: Promise.resolve({ name }) }];
}

describe("POST /api/integrations/[name]/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHealthCheck.mockResolvedValue(true);
    mockStore.retrieve.mockResolvedValue({ botToken: "xoxb-test" });
    mockStore.updateStatus.mockResolvedValue(undefined);
    mockFindFirst.mockResolvedValue(null);
  });

  it("returns CONNECTED when health check passes for API-key integration", async () => {
    const [req, ctx] = makeRequest("slack");
    const res = await POST(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.name).toBe("slack");
    expect(body.status).toBe("CONNECTED");
    expect(body.lastCheckedAt).toBeDefined();
    expect(mockStore.retrieve).toHaveBeenCalledWith("user_1", "slack");
    expect(mockHealthCheck).toHaveBeenCalledWith({ botToken: "xoxb-test" });
  });

  it("returns FAILED when health check fails", async () => {
    mockHealthCheck.mockResolvedValue(false);
    const [req, ctx] = makeRequest("slack");
    const res = await POST(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("FAILED");
  });

  it("uses Account table tokens for Google integration and returns CONNECTED", async () => {
    mockFindFirst.mockResolvedValue({ access_token: "goog-token-123" });
    const [req, ctx] = makeRequest("google");
    const res = await POST(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.name).toBe("google");
    expect(body.status).toBe("CONNECTED");
    expect(mockFindFirst).toHaveBeenCalledWith({
      where: { userId: "user_1", provider: "google" },
      select: { access_token: true },
    });
    expect(mockHealthCheck).toHaveBeenCalledWith({ accessToken: "goog-token-123" });
    expect(mockStore.retrieve).not.toHaveBeenCalled();
  });

  it("returns 404 for Google integration when no Account tokens", async () => {
    mockFindFirst.mockResolvedValue(null);
    const [req, ctx] = makeRequest("google");
    const res = await POST(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toMatch(/No Google account linked/);
  });

  it("returns 404 when no credentials stored for API-key integration", async () => {
    mockStore.retrieve.mockRejectedValue(new Error("No credentials found"));
    const [req, ctx] = makeRequest("slack");
    const res = await POST(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toMatch(/No credentials configured/);
  });

  it("returns 400 for invalid integration name", async () => {
    const [req, ctx] = makeRequest("not-a-real-integration");
    const res = await POST(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Invalid integration name");
  });

  it("updates status for non-Google integrations", async () => {
    const [req, ctx] = makeRequest("slack");
    await POST(req, ctx);

    expect(mockStore.updateStatus).toHaveBeenCalledWith("user_1", "slack", "CONNECTED");
  });

  it("does NOT update status for Google integrations", async () => {
    mockFindFirst.mockResolvedValue({ access_token: "goog-token" });
    const [req, ctx] = makeRequest("google");
    await POST(req, ctx);

    expect(mockStore.updateStatus).not.toHaveBeenCalled();
  });

  it("does NOT update status for google-analytics integration", async () => {
    mockFindFirst.mockResolvedValue({ access_token: "goog-token" });
    const [req, ctx] = makeRequest("google-analytics");
    await POST(req, ctx);

    expect(mockStore.updateStatus).not.toHaveBeenCalled();
  });
});
