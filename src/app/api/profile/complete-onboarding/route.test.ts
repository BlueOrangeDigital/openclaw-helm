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

import { POST } from "./route";
import { prisma } from "@/server/db/client";

const mockSession = {
  user: { id: "user_1", email: "test@blueorange.digital", role: "OWNER" },
};

describe("POST /api/profile/complete-onboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(mockSession);
  });

  it("marks onboarding as complete", async () => {
    const profile = { id: "p1", userId: "user_1", onboardingCompleted: true };
    vi.mocked(prisma.userProfile.upsert).mockResolvedValue(profile as never);

    const res = await POST();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.profile.onboardingCompleted).toBe(true);
  });

  it("returns 401 when not authenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const res = await POST();
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error).toBe("Unauthorized");
  });

  it("returns 500 on unexpected error", async () => {
    vi.mocked(prisma.userProfile.upsert).mockRejectedValue(new Error("DB down"));

    const res = await POST();
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toBe("Internal server error");
  });
});
