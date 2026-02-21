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
    user: {
      findUnique: vi.fn(),
    },
  },
}));

import {
  getSession,
  requireAuth,
  requireRole,
  requireRoleOneOf,
  isAllowedDomain,
  authConfig,
} from "./auth";

describe("isAllowedDomain", () => {
  it("allows @blueorange.digital emails", () => {
    expect(isAllowedDomain("user@blueorange.digital")).toBe(true);
  });

  it("rejects non-blueorange.digital emails", () => {
    expect(isAllowedDomain("user@gmail.com")).toBe(false);
  });

  it("rejects emails with similar but different domains", () => {
    expect(isAllowedDomain("user@notblueorange.digital")).toBe(false);
  });

  it("rejects undefined/null emails", () => {
    expect(isAllowedDomain(undefined)).toBe(false);
    expect(isAllowedDomain(null)).toBe(false);
    expect(isAllowedDomain("")).toBe(false);
  });
});

describe("getSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns session when authenticated", async () => {
    const mockSession = {
      user: {
        id: "user_1",
        email: "admin@blueorange.digital",
        role: "ADMIN",
      },
    };
    mockAuth.mockResolvedValueOnce(mockSession);

    const session = await getSession();
    expect(session).toEqual(mockSession);
  });

  it("returns null when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const session = await getSession();
    expect(session).toBeNull();
  });
});

describe("requireAuth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns session when authenticated", async () => {
    const mockSession = {
      user: {
        id: "user_1",
        email: "admin@blueorange.digital",
        role: "ADMIN",
      },
    };
    mockAuth.mockResolvedValueOnce(mockSession);

    const session = await requireAuth();
    expect(session).toEqual(mockSession);
  });

  it("throws 401 error when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    await expect(requireAuth()).rejects.toThrow("Unauthorized");
    await expect(
      (async () => {
        mockAuth.mockResolvedValueOnce(null);
        try {
          await requireAuth();
        } catch (error) {
          const err = error as Error & { status?: number };
          expect(err.status).toBe(401);
          throw err;
        }
      })()
    ).rejects.toThrow();
  });
});

describe("requireRole", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns session when user has required role", async () => {
    const mockSession = {
      user: {
        id: "user_1",
        email: "admin@blueorange.digital",
        role: "ADMIN",
      },
    };
    mockAuth.mockResolvedValueOnce(mockSession);

    const session = await requireRole("ADMIN");
    expect(session).toEqual(mockSession);
  });

  it("throws 403 when user does not have required role", async () => {
    const mockSession = {
      user: {
        id: "user_1",
        email: "viewer@blueorange.digital",
        role: "VIEWER",
      },
    };
    mockAuth.mockResolvedValueOnce(mockSession);

    await expect(requireRole("ADMIN")).rejects.toThrow("Forbidden");
  });

  it("throws 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    await expect(requireRole("ADMIN")).rejects.toThrow("Unauthorized");
  });
});

describe("requireRoleOneOf", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns session when user has one of the allowed roles", async () => {
    const mockSession = {
      user: {
        id: "user_1",
        email: "admin@blueorange.digital",
        role: "ADMIN",
      },
    };
    mockAuth.mockResolvedValueOnce(mockSession);

    const session = await requireRoleOneOf(["ADMIN", "MANAGER"]);
    expect(session).toEqual(mockSession);
  });

  it("throws 403 when user role is not in the allowed list", async () => {
    const mockSession = {
      user: {
        id: "user_1",
        email: "viewer@blueorange.digital",
        role: "VIEWER",
      },
    };
    mockAuth.mockResolvedValueOnce(mockSession);

    await expect(requireRoleOneOf(["ADMIN", "MANAGER"])).rejects.toThrow(
      "Forbidden"
    );
  });

  it("throws 401 when not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    await expect(requireRoleOneOf(["ADMIN"])).rejects.toThrow("Unauthorized");
  });
});

describe("authConfig", () => {
  it("has signIn callback that rejects non-allowed domains", () => {
    const signInCallback = authConfig.callbacks?.signIn;
    expect(signInCallback).toBeDefined();

    if (signInCallback) {
      const result = signInCallback({
        user: { email: "user@gmail.com" },
        account: null,
        profile: undefined,
      } as Parameters<typeof signInCallback>[0]);
      expect(result).toBe(false);
    }
  });

  it("has signIn callback that allows blueorange.digital emails", () => {
    const signInCallback = authConfig.callbacks?.signIn;
    expect(signInCallback).toBeDefined();

    if (signInCallback) {
      const result = signInCallback({
        user: { email: "user@blueorange.digital" },
        account: null,
        profile: undefined,
      } as Parameters<typeof signInCallback>[0]);
      expect(result).toBe(true);
    }
  });

  it("uses JWT strategy", () => {
    expect(authConfig.session?.strategy).toBe("jwt");
  });
});
