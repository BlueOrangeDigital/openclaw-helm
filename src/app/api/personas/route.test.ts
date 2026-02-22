import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Hoist mocks so they're available before module imports
const { mockAuth, mockSlackArchive, mockSlackManifestDeleteApp, mockCredentialDecrypt } = vi.hoisted(() => {
  return {
    mockAuth: vi.fn(),
    mockSlackArchive: vi.fn().mockResolvedValue({}),
    mockSlackManifestDeleteApp: vi.fn().mockResolvedValue(undefined),
    mockCredentialDecrypt: vi.fn((val: string) => `decrypted:${val}`),
  };
});

vi.mock("next-auth", () => {
  return {
    default: vi.fn(() => ({
      handlers: { GET: vi.fn(), POST: vi.fn() },
      auth: mockAuth,
      signIn: vi.fn(),
      signOut: vi.fn(),
    })),
  };
});

vi.mock("next-auth/providers/google", () => ({
  default: vi.fn(() => ({ id: "google", name: "Google" })),
}));

vi.mock("@auth/prisma-adapter", () => ({
  PrismaAdapter: vi.fn(() => ({})),
}));

vi.mock("@/server/db/client", () => ({
  prisma: {
    persona: {
      findMany: vi.fn(),
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    slackApp: {
      findUnique: vi.fn(),
    },
    user: { findUnique: vi.fn() },
  },
}));

vi.mock("@slack/web-api", () => ({
  WebClient: class {
    conversations = { archive: mockSlackArchive };
  },
}));

vi.mock("@/server/integrations/credential-store", () => ({
  CredentialStore: class {
    decrypt = mockCredentialDecrypt;
  },
}));

vi.mock("@/server/services/slack-manifest", () => ({
  SlackManifestService: class {
    deleteApp = mockSlackManifestDeleteApp;
  },
}));

import { GET, POST } from "./route";
import {
  GET as GET_BY_ID,
  PATCH,
  DELETE,
} from "./[id]/route";
import { prisma } from "@/server/db/client";

const adminSession = {
  user: { id: "u1", name: "Admin", email: "admin@blueorangedigital.com", role: "ADMIN" },
};

const ownerSession = {
  user: { id: "u2", name: "Owner", email: "owner@blueorangedigital.com", role: "OWNER" },
};

const mockPersona = {
  id: "persona_1",
  ownerUserId: "u2",
  name: "Scout",
  avatarUrl: null,
  personalityConfig: {},
  slackBotToken: null,
  slackChannelId: null,
  defaultWorkflowId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeRequest(
  body: unknown,
  method = "POST",
  path = "/api/personas",
): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method,
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
}

describe("GET /api/personas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns all personas for ADMIN", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    vi.mocked(prisma.persona.findMany).mockResolvedValueOnce([mockPersona] as never);

    const response = await GET();
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toHaveLength(1);
    expect(vi.mocked(prisma.persona.findMany)).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });

  it("returns only owned personas for OWNER", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findMany).mockResolvedValueOnce([mockPersona] as never);

    const response = await GET();
    expect(response.status).toBe(200);
    expect(vi.mocked(prisma.persona.findMany)).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerUserId: "u2" } }),
    );
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const response = await GET();
    expect(response.status).toBe(401);
  });
});

describe("POST /api/personas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a persona with valid data", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.create).mockResolvedValueOnce(mockPersona as never);

    const request = makeRequest({
      name: "Scout",
      ownerUserId: "should_be_ignored",
    });

    const response = await POST(request);
    expect(response.status).toBe(201);
    // Verify ownerUserId is set to session user, not the provided value
    expect(vi.mocked(prisma.persona.create)).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ ownerUserId: "u2" }),
      }),
    );
  });

  it("returns 400 for invalid data", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);

    const request = makeRequest({
      // missing name
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.error).toBe("Validation error");
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const request = makeRequest({
      name: "Scout",
      ownerUserId: "u2",
    });

    const response = await POST(request);
    expect(response.status).toBe(401);
  });
});

describe("GET /api/personas/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns persona for ADMIN", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(mockPersona as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.id).toBe("persona_1");
  });

  it("returns 404 for non-existent persona", async () => {
    mockAuth.mockResolvedValueOnce(adminSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/personas/missing");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "missing" }),
    });
    expect(response.status).toBe(404);
  });

  it("returns 403 when OWNER accesses another user's persona", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce({
      ...mockPersona,
      ownerUserId: "other_user",
    } as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(403);
  });

  it("allows OWNER to access their own persona", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(mockPersona as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(200);
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/personas/persona_1");
    const response = await GET_BY_ID(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(401);
  });
});

describe("PATCH /api/personas/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates a persona", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(mockPersona as never);
    vi.mocked(prisma.persona.update).mockResolvedValueOnce({
      ...mockPersona,
      name: "Updated Scout",
    } as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1", {
      method: "PATCH",
      body: JSON.stringify({ name: "Updated Scout" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.name).toBe("Updated Scout");
  });

  it("returns 404 when persona does not exist", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/personas/missing", {
      method: "PATCH",
      body: JSON.stringify({ name: "Updated" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "missing" }),
    });
    expect(response.status).toBe(404);
  });

  it("returns 403 when OWNER updates another user's persona", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce({
      ...mockPersona,
      ownerUserId: "other_user",
    } as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1", {
      method: "PATCH",
      body: JSON.stringify({ name: "Updated" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(403);
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/personas/persona_1", {
      method: "PATCH",
      body: JSON.stringify({ name: "Updated" }),
      headers: { "Content-Type": "application/json" },
    });

    const response = await PATCH(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(401);
  });
});

describe("DELETE /api/personas/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deletes a persona", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(mockPersona as never);
    vi.mocked(prisma.persona.delete).mockResolvedValueOnce(mockPersona as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1", {
      method: "DELETE",
    });

    const response = await DELETE(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.success).toBe(true);
  });

  it("returns 404 when persona does not exist", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/personas/missing", {
      method: "DELETE",
    });

    const response = await DELETE(request, {
      params: Promise.resolve({ id: "missing" }),
    });
    expect(response.status).toBe(404);
  });

  it("returns 403 when OWNER deletes another user's persona", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce({
      ...mockPersona,
      ownerUserId: "other_user",
    } as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1", {
      method: "DELETE",
    });

    const response = await DELETE(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(403);
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const request = new NextRequest("http://localhost/api/personas/persona_1", {
      method: "DELETE",
    });

    const response = await DELETE(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(401);
  });

  it("cleans up Slack app and archives channel when SlackApp is ACTIVE", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(mockPersona as never);
    vi.mocked((prisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValueOnce({
      id: "sa-1",
      personaId: "persona_1",
      slackAppId: "A_SLACK_APP",
      status: "ACTIVE",
      botToken: "encrypted-bot-token",
      channelId: "C_CHANNEL",
    });
    vi.mocked(prisma.persona.delete).mockResolvedValueOnce(mockPersona as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1", {
      method: "DELETE",
    });

    const response = await DELETE(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(200);
    expect(mockSlackArchive).toHaveBeenCalledWith({ channel: "C_CHANNEL" });
    expect(mockSlackManifestDeleteApp).toHaveBeenCalledWith("sa-1");
    expect(prisma.persona.delete).toHaveBeenCalledWith({ where: { id: "persona_1" } });
  });

  it("proceeds normally when no SlackApp exists", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(mockPersona as never);
    vi.mocked((prisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValueOnce(null);
    vi.mocked(prisma.persona.delete).mockResolvedValueOnce(mockPersona as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1", {
      method: "DELETE",
    });

    const response = await DELETE(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(200);
    expect(mockSlackArchive).not.toHaveBeenCalled();
    expect(mockSlackManifestDeleteApp).not.toHaveBeenCalled();
    expect(prisma.persona.delete).toHaveBeenCalledWith({ where: { id: "persona_1" } });
  });

  it("proceeds with deletion even if Slack cleanup fails", async () => {
    mockAuth.mockResolvedValueOnce(ownerSession);
    vi.mocked(prisma.persona.findUnique).mockResolvedValueOnce(mockPersona as never);
    vi.mocked((prisma as unknown as { slackApp: { findUnique: ReturnType<typeof vi.fn> } }).slackApp.findUnique).mockResolvedValueOnce({
      id: "sa-1",
      personaId: "persona_1",
      slackAppId: "A_SLACK_APP",
      status: "ACTIVE",
      botToken: "encrypted-bot-token",
      channelId: "C_CHANNEL",
    });
    mockSlackArchive.mockRejectedValueOnce(new Error("Slack API error"));
    vi.mocked(prisma.persona.delete).mockResolvedValueOnce(mockPersona as never);

    const request = new NextRequest("http://localhost/api/personas/persona_1", {
      method: "DELETE",
    });

    const response = await DELETE(request, {
      params: Promise.resolve({ id: "persona_1" }),
    });
    expect(response.status).toBe(200);
    expect(prisma.persona.delete).toHaveBeenCalledWith({ where: { id: "persona_1" } });
  });
});
