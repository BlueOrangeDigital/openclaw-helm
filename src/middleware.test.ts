import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";

// Mock next-auth
vi.mock("@/lib/auth", () => ({
  auth: (handler: (req: unknown) => unknown) => handler,
}));

// Mock next/server
vi.mock("next/server", async () => {
  const actual = await vi.importActual("next/server");
  return {
    ...actual,
    NextResponse: {
      next: vi.fn(() => ({ type: "next" })),
      redirect: vi.fn((url: URL) => ({ type: "redirect", url })),
      json: vi.fn((body: unknown, init?: { status: number }) => ({
        type: "json",
        body,
        status: init?.status,
      })),
    },
  };
});

// Import after mocks are set up
// eslint-disable-next-line @typescript-eslint/no-require-imports -- mock strips NextAuth wrapper to a plain function
import middleware from "./middleware";
const mw = middleware as unknown as (req: ReturnType<typeof createMockRequest>) => unknown;

function createMockRequest(pathname: string, authenticated: boolean) {
  return {
    nextUrl: { pathname },
    url: `http://localhost:3000${pathname}`,
    auth: authenticated ? { user: { id: "user_1" } } : null,
  };
}

describe("middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("public routes (no auth required)", () => {
    it("allows unauthenticated access to /api/auth/signin", () => {
      const req = createMockRequest("/api/auth/signin", false);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
    });

    it("allows unauthenticated access to /api/webhooks/slack", () => {
      const req = createMockRequest("/api/webhooks/slack", false);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
    });

    it("allows unauthenticated access to /api/webhooks/slack/events", () => {
      const req = createMockRequest("/api/webhooks/slack/events", false);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
    });
  });

  describe("/dashboard routes", () => {
    it("redirects unauthenticated requests to sign in", () => {
      const req = createMockRequest("/dashboard", false);
      mw(req);
      expect(NextResponse.redirect).toHaveBeenCalled();
    });

    it("allows authenticated access to /dashboard", () => {
      const req = createMockRequest("/dashboard", true);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
    });
  });

  describe("deny-by-default for /api/* routes", () => {
    const protectedPaths = [
      "/api/integrations",
      "/api/integrations/slack/credentials",
      "/api/integrations/slack/health",
      "/api/skills",
      "/api/skills/abc123",
      "/api/workflows",
      "/api/tools",
      "/api/costs",
      "/api/costs/summary",
      "/api/profile",
      "/api/agents",
      "/api/agents/abc123/chat",
      "/api/personas",
      "/api/personas/abc123",
      "/api/approvals",
      "/api/approvals/abc123",
      "/api/audit",
      "/api/events",
      "/api/workspace/slack-config",
    ];

    it.each(protectedPaths)(
      "returns 401 for unauthenticated request to %s",
      (path) => {
        const req = createMockRequest(path, false);
        mw(req);
        expect(NextResponse.json).toHaveBeenCalledWith(
          { error: "Unauthorized" },
          { status: 401 },
        );
      },
    );

    it.each(protectedPaths)(
      "allows authenticated access to %s",
      (path) => {
        const req = createMockRequest(path, true);
        mw(req);
        expect(NextResponse.next).toHaveBeenCalled();
        expect(NextResponse.json).not.toHaveBeenCalled();
      },
    );
  });

  describe("non-API routes", () => {
    it("allows unauthenticated access to public pages", () => {
      const req = createMockRequest("/", false);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
    });

    it("allows access to /onboarding", () => {
      const req = createMockRequest("/onboarding", false);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
    });
  });
});
