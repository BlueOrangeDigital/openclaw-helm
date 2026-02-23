import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn().mockResolvedValue({
    user: { id: "user_1", email: "test@test.com", role: "OWNER" },
  }),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    integrationCredential: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    account: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));

import { GET } from "./route";
import { prisma } from "@/server/db/client";
import { requireAuth } from "@/lib/auth";
import { INTEGRATION_NAMES } from "@/lib/validation";

const mockPrisma = prisma as unknown as {
  integrationCredential: { findMany: ReturnType<typeof vi.fn> };
  account: { findFirst: ReturnType<typeof vi.fn> };
};

describe("GET /api/integrations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (requireAuth as ReturnType<typeof vi.fn>).mockResolvedValue({
      user: { id: "user_1", email: "test@test.com", role: "OWNER" },
    });
    mockPrisma.integrationCredential.findMany.mockResolvedValue([]);
    mockPrisma.account.findFirst.mockResolvedValue(null);
  });

  it("returns all 11 integrations with NOT_CONFIGURED status when no credentials exist", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.integrations).toHaveLength(11);
    expect(body.integrations.every((i: { status: string }) => i.status === "NOT_CONFIGURED")).toBe(true);
    expect(body.integrations.every((i: { hasCredentials: boolean }) => i.hasCredentials === false)).toBe(true);

    const names = body.integrations.map((i: { name: string }) => i.name);
    expect(names).toEqual([...INTEGRATION_NAMES]);
  });

  it("returns CONNECTED status for Google integrations when Google access_token exists", async () => {
    mockPrisma.account.findFirst.mockResolvedValue({
      access_token: "google-token-123",
    });

    const response = await GET();
    const body = await response.json();

    const google = body.integrations.find((i: { name: string }) => i.name === "google");
    const googleAnalytics = body.integrations.find((i: { name: string }) => i.name === "google-analytics");

    expect(google.status).toBe("CONNECTED");
    expect(google.hasCredentials).toBe(true);
    expect(google.lastCheckedAt).toBeNull();

    expect(googleAnalytics.status).toBe("CONNECTED");
    expect(googleAnalytics.hasCredentials).toBe(true);
  });

  it("returns correct status for API-key integrations from IntegrationCredential table", async () => {
    const lastChecked = new Date("2026-01-15T10:00:00Z");
    mockPrisma.integrationCredential.findMany.mockResolvedValue([
      { integration: "slack", status: "CONNECTED", lastCheckedAt: lastChecked },
      { integration: "hubspot", status: "ERROR", lastCheckedAt: lastChecked },
    ]);

    const response = await GET();
    const body = await response.json();

    const slack = body.integrations.find((i: { name: string }) => i.name === "slack");
    expect(slack.status).toBe("CONNECTED");
    expect(slack.hasCredentials).toBe(true);
    expect(slack.lastCheckedAt).toBe(lastChecked.toISOString());

    const hubspot = body.integrations.find((i: { name: string }) => i.name === "hubspot");
    expect(hubspot.status).toBe("ERROR");
    expect(hubspot.hasCredentials).toBe(true);
  });

  it("returns NOT_CONFIGURED for Google integrations when no Google Account exists", async () => {
    mockPrisma.account.findFirst.mockResolvedValue(null);

    const response = await GET();
    const body = await response.json();

    const google = body.integrations.find((i: { name: string }) => i.name === "google");
    const googleAnalytics = body.integrations.find((i: { name: string }) => i.name === "google-analytics");

    expect(google.status).toBe("NOT_CONFIGURED");
    expect(google.hasCredentials).toBe(false);
    expect(googleAnalytics.status).toBe("NOT_CONFIGURED");
    expect(googleAnalytics.hasCredentials).toBe(false);
  });

  it("returns hasCredentials: true for integrations with stored credentials", async () => {
    mockPrisma.integrationCredential.findMany.mockResolvedValue([
      { integration: "apollo", status: "CONNECTED", lastCheckedAt: null },
      { integration: "asana", status: "CONNECTED", lastCheckedAt: null },
    ]);

    const response = await GET();
    const body = await response.json();

    const apollo = body.integrations.find((i: { name: string }) => i.name === "apollo");
    expect(apollo.hasCredentials).toBe(true);
    expect(apollo.status).toBe("CONNECTED");

    const asana = body.integrations.find((i: { name: string }) => i.name === "asana");
    expect(asana.hasCredentials).toBe(true);

    // Integrations without credentials should have hasCredentials: false
    const webResearch = body.integrations.find((i: { name: string }) => i.name === "web-research");
    expect(webResearch.hasCredentials).toBe(false);
    expect(webResearch.status).toBe("NOT_CONFIGURED");
  });

  it("returns 401 when requireAuth throws", async () => {
    const authError = new Error("Unauthorized");
    (authError as Error & { status: number }).status = 401;
    (requireAuth as ReturnType<typeof vi.fn>).mockRejectedValue(authError);

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.error).toBe("Unauthorized");
  });

  it("returns 500 for unexpected errors", async () => {
    mockPrisma.integrationCredential.findMany.mockRejectedValue(
      new Error("DB connection failed"),
    );

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error).toBe("Internal server error");
  });
});
