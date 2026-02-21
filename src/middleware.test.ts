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
import middleware from "./middleware";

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

  describe("/api/auth routes", () => {
    it("allows unauthenticated access to /api/auth/signin", () => {
      const req = createMockRequest("/api/auth/signin", false);
      middleware(req as never);
      expect(NextResponse.next).toHaveBeenCalled();
    });
  });

  describe("/api/webhooks routes", () => {
    it("allows unauthenticated access to /api/webhooks/slack", () => {
      const req = createMockRequest("/api/webhooks/slack", false);
      middleware(req as never);
      expect(NextResponse.next).toHaveBeenCalled();
    });
  });

  describe("/dashboard routes", () => {
    it("redirects unauthenticated requests to sign in", () => {
      const req = createMockRequest("/dashboard", false);
      middleware(req as never);
      expect(NextResponse.redirect).toHaveBeenCalled();
    });

    it("allows authenticated access to /dashboard", () => {
      const req = createMockRequest("/dashboard", true);
      middleware(req as never);
      expect(NextResponse.next).toHaveBeenCalled();
    });
  });

  describe("/api/integrations routes", () => {
    it("returns 401 JSON for unauthenticated requests to /api/integrations", () => {
      const req = createMockRequest("/api/integrations", false);
      middleware(req as never);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("returns 401 for unauthenticated /api/integrations/slack/credentials", () => {
      const req = createMockRequest(
        "/api/integrations/slack/credentials",
        false,
      );
      middleware(req as never);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("returns 401 for unauthenticated /api/integrations/slack/health", () => {
      const req = createMockRequest("/api/integrations/slack/health", false);
      middleware(req as never);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("allows authenticated access to /api/integrations", () => {
      const req = createMockRequest("/api/integrations", true);
      middleware(req as never);
      expect(NextResponse.next).toHaveBeenCalled();
      expect(NextResponse.json).not.toHaveBeenCalled();
    });

    it("allows authenticated access to /api/integrations/slack/health", () => {
      const req = createMockRequest("/api/integrations/slack/health", true);
      middleware(req as never);
      expect(NextResponse.next).toHaveBeenCalled();
      expect(NextResponse.json).not.toHaveBeenCalled();
    });
  });
});
