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

  describe("/api/auth routes", () => {
    it("allows unauthenticated access to /api/auth/signin", () => {
      const req = createMockRequest("/api/auth/signin", false);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
    });
  });

  describe("/api/webhooks routes", () => {
    it("allows unauthenticated access to /api/webhooks/slack", () => {
      const req = createMockRequest("/api/webhooks/slack", false);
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

  describe("/api/integrations routes", () => {
    it("returns 401 JSON for unauthenticated requests to /api/integrations", () => {
      const req = createMockRequest("/api/integrations", false);
      mw(req);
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
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("returns 401 for unauthenticated /api/integrations/slack/health", () => {
      const req = createMockRequest("/api/integrations/slack/health", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("allows authenticated access to /api/integrations", () => {
      const req = createMockRequest("/api/integrations", true);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
      expect(NextResponse.json).not.toHaveBeenCalled();
    });

    it("allows authenticated access to /api/integrations/slack/health", () => {
      const req = createMockRequest("/api/integrations/slack/health", true);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
      expect(NextResponse.json).not.toHaveBeenCalled();
    });
  });

  describe("/api/skills routes", () => {
    it("returns 401 for unauthenticated /api/skills", () => {
      const req = createMockRequest("/api/skills", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("returns 401 for unauthenticated /api/skills/abc123", () => {
      const req = createMockRequest("/api/skills/abc123", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("allows authenticated access to /api/skills", () => {
      const req = createMockRequest("/api/skills", true);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
      expect(NextResponse.json).not.toHaveBeenCalled();
    });
  });

  describe("/api/workflows routes", () => {
    it("returns 401 for unauthenticated /api/workflows", () => {
      const req = createMockRequest("/api/workflows", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("allows authenticated access to /api/workflows", () => {
      const req = createMockRequest("/api/workflows", true);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
      expect(NextResponse.json).not.toHaveBeenCalled();
    });
  });

  describe("/api/tools routes", () => {
    it("returns 401 for unauthenticated /api/tools", () => {
      const req = createMockRequest("/api/tools", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("allows authenticated access to /api/tools", () => {
      const req = createMockRequest("/api/tools", true);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
      expect(NextResponse.json).not.toHaveBeenCalled();
    });
  });

  describe("/api/drive-sync routes", () => {
    beforeEach(() => vi.clearAllMocks());

    it("returns 401 for unauthenticated requests to /api/drive-sync", () => {
      const req = createMockRequest("/api/drive-sync", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("allows authenticated requests to /api/drive-sync", () => {
      const req = createMockRequest("/api/drive-sync", true);
      mw(req);
      expect(NextResponse.json).not.toHaveBeenCalled();
      expect(NextResponse.next).toHaveBeenCalled();
    });

    it("returns 401 for unauthenticated /api/drive-sync/cron", () => {
      const req = createMockRequest("/api/drive-sync/cron", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("returns 401 for unauthenticated /api/drive-sync/abc/trigger", () => {
      const req = createMockRequest("/api/drive-sync/abc/trigger", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });
  });

  describe("/api/costs routes", () => {
    it("returns 401 for unauthenticated /api/costs", () => {
      const req = createMockRequest("/api/costs", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("returns 401 for unauthenticated /api/costs/summary", () => {
      const req = createMockRequest("/api/costs/summary", false);
      mw(req);
      expect(NextResponse.json).toHaveBeenCalledWith(
        { error: "Unauthorized" },
        { status: 401 },
      );
    });

    it("allows authenticated access to /api/costs", () => {
      const req = createMockRequest("/api/costs", true);
      mw(req);
      expect(NextResponse.next).toHaveBeenCalled();
      expect(NextResponse.json).not.toHaveBeenCalled();
    });
  });
});
