import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(),
}));

vi.mock("@/server/integrations/registry-setup", () => ({
  createDefaultRegistry: () => ({
    listAvailable: () => ["slack", "apollo"],
    getAdapter: (name: string) => ({
      getAvailableTools: () =>
        name === "slack"
          ? [{ name: "postMessage", description: "Post a message" }]
          : [{ name: "searchPeople", description: "Search people" }],
    }),
  }),
}));

import { GET } from "./route";
import { requireRole } from "@/lib/auth";
import { NextRequest } from "next/server";

describe("GET /api/tools", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns available tools for admin", async () => {
    vi.mocked(requireRole).mockResolvedValue({ user: { id: "u1", role: "ADMIN" } } as never);

    const req = new NextRequest("http://localhost:3000/api/tools");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.tools).toHaveLength(2);
    expect(body.tools).toContainEqual({ ref: "slack.postMessage", description: "Post a message", adapter: "slack" });
    expect(body.tools).toContainEqual({ ref: "apollo.searchPeople", description: "Search people", adapter: "apollo" });
  });

  it("returns 403 for non-admin", async () => {
    const authError = new Error("Forbidden");
    Object.assign(authError, { status: 403 });
    vi.mocked(requireRole).mockRejectedValue(authError);

    const req = new NextRequest("http://localhost:3000/api/tools");
    const res = await GET(req);

    expect(res.status).toBe(403);
  });
});
