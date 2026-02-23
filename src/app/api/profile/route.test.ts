import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockAuth } = vi.hoisted(() => {
  return { mockAuth: vi.fn() };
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
    userProfile: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    auditLog: {
      create: vi.fn().mockResolvedValue({}),
    },
    user: { findUnique: vi.fn() },
  },
}));

import { GET, PUT } from "./route";
import { prisma } from "@/server/db/client";

const mockSession = {
  user: { id: "user_1", email: "test@blueorange.digital", role: "OWNER" },
};

describe("GET /api/profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(mockSession);
  });

  it("returns profile when it exists", async () => {
    const profile = { id: "p1", userId: "user_1", title: "CEO" };
    vi.mocked(prisma.userProfile.findUnique).mockResolvedValue(profile as never);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.profile).toEqual(profile);
  });

  it("returns null when no profile exists", async () => {
    vi.mocked(prisma.userProfile.findUnique).mockResolvedValue(null);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.profile).toBeNull();
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe("Unauthorized");
  });

  it("returns 500 on unexpected error", async () => {
    vi.mocked(prisma.userProfile.findUnique).mockRejectedValue(new Error("DB down"));

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Internal server error");
  });
});

describe("PUT /api/profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(mockSession);
  });

  it("creates/updates profile with valid data", async () => {
    const profile = { id: "p1", userId: "user_1", title: "CEO" };
    vi.mocked(prisma.userProfile.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.userProfile.upsert).mockResolvedValue(profile as never);

    const request = new Request("http://localhost/api/profile", {
      method: "PUT",
      body: JSON.stringify({ title: "CEO", company: "Blue Orange Digital" }),
    });

    const res = await PUT(request);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.profile).toEqual(profile);
  });

  it("returns 400 for invalid data", async () => {
    const request = new Request("http://localhost/api/profile", {
      method: "PUT",
      body: JSON.stringify({ title: "a".repeat(101) }),
    });

    const res = await PUT(request);
    expect(res.status).toBe(400);
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const request = new Request("http://localhost/api/profile", {
      method: "PUT",
      body: JSON.stringify({ title: "CEO" }),
    });

    const res = await PUT(request);
    expect(res.status).toBe(401);
  });

  it("returns 500 on unexpected error", async () => {
    vi.mocked(prisma.userProfile.findUnique).mockResolvedValue(null);
    vi.mocked(prisma.userProfile.upsert).mockRejectedValue(new Error("DB down"));

    const request = new Request("http://localhost/api/profile", {
      method: "PUT",
      body: JSON.stringify({ title: "CEO" }),
    });

    const res = await PUT(request);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Internal server error");
  });
});
