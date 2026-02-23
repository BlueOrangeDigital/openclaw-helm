import { describe, it, expect, vi, beforeEach } from "vitest";
import { LumaAdapter } from "./adapter";

describe("LumaAdapter", () => {
  let adapter: LumaAdapter;

  beforeEach(() => {
    adapter = new LumaAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("luma");
  });

  describe("healthCheck", () => {
    it("returns true when API responds ok", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 200 }));
      const result = await adapter.healthCheck({ apiKey: "test-key" });
      expect(result).toBe(true);
      expect(fetch).toHaveBeenCalledWith(
        "https://api.lu.ma/public/v1/user/get-self",
        { headers: { "x-luma-api-key": "test-key" } },
      );
    });

    it("returns false when API responds with error", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 401 }));
      const result = await adapter.healthCheck({ apiKey: "bad-key" });
      expect(result).toBe(false);
    });

    it("returns false when fetch throws", async () => {
      vi.mocked(fetch).mockRejectedValue(new Error("Network error"));
      const result = await adapter.healthCheck({ apiKey: "key" });
      expect(result).toBe(false);
    });
  });

  describe("callTool", () => {
    const creds = { apiKey: "test-key" };

    describe("createEvent", () => {
      it("creates event and returns id + registration URL", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response(
            JSON.stringify({
              event: {
                api_id: "evt-123",
                url: "https://lu.ma/abc123",
              },
            }),
          ),
        );

        const result = await adapter.callTool(
          "createEvent",
          {
            name: "AI Workshop",
            description: "Learn about AI",
            start_at: "2026-03-15T14:00:00Z",
            end_at: "2026-03-15T16:00:00Z",
            timezone: "America/New_York",
          },
          creds,
        );

        expect(result).toEqual({
          eventId: "evt-123",
          registrationUrl: "https://lu.ma/abc123",
        });
        expect(fetch).toHaveBeenCalledWith(
          "https://api.lu.ma/public/v1/event/create",
          expect.objectContaining({
            method: "POST",
            headers: expect.objectContaining({
              "x-luma-api-key": "test-key",
            }),
          }),
        );
      });

      it("rejects invalid timezone", async () => {
        await expect(
          adapter.callTool(
            "createEvent",
            {
              name: "Test",
              description: "Test",
              start_at: "2026-03-15T14:00:00Z",
              timezone: "Not/A/Timezone",
            },
            creds,
          ),
        ).rejects.toThrow("Invalid timezone");
      });

      it("strips HTML from description", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response(
            JSON.stringify({
              event: { api_id: "evt-1", url: "https://lu.ma/x" },
            }),
          ),
        );

        await adapter.callTool(
          "createEvent",
          {
            name: "Test",
            description: "<script>alert('xss')</script>Learn AI",
            start_at: "2026-03-15T14:00:00Z",
            timezone: "America/New_York",
          },
          creds,
        );

        const body = JSON.parse(
          (vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string,
        );
        expect(body.description).toBe("alert('xss')Learn AI");
      });

      it("throws on API error", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response("Unauthorized", { status: 401 }),
        );
        await expect(
          adapter.callTool(
            "createEvent",
            {
              name: "Test",
              description: "Test",
              start_at: "2026-03-15T14:00:00Z",
              timezone: "America/New_York",
            },
            creds,
          ),
        ).rejects.toThrow("Luma API error: 401");
      });
    });

    describe("getEvent", () => {
      it("fetches event by ID", async () => {
        const eventData = {
          event: {
            api_id: "evt-123",
            name: "AI Workshop",
            url: "https://lu.ma/abc123",
          },
        };
        vi.mocked(fetch).mockResolvedValue(
          new Response(JSON.stringify(eventData)),
        );

        const result = await adapter.callTool("getEvent", { eventId: "evt-123" }, creds);
        expect(result).toEqual(eventData);
        expect(fetch).toHaveBeenCalledWith(
          "https://api.lu.ma/public/v1/event/get?api_id=evt-123",
          expect.objectContaining({
            headers: expect.objectContaining({ "x-luma-api-key": "test-key" }),
          }),
        );
      });
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown",
      );
    });
  });

  describe("getAvailableTools", () => {
    it("returns two tool definitions", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(2);
    });

    it("each tool has required fields", () => {
      for (const tool of adapter.getAvailableTools()) {
        expect(tool).toHaveProperty("name");
        expect(tool).toHaveProperty("description");
        expect(tool).toHaveProperty("inputSchema");
      }
    });

    it("includes expected methods", () => {
      const names = adapter.getAvailableTools().map((t) => t.name);
      expect(names).toContain("createEvent");
      expect(names).toContain("getEvent");
    });
  });
});
