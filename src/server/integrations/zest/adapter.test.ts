import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ZestAdapter } from "./adapter";

describe("ZestAdapter", () => {
  let adapter: ZestAdapter;

  beforeEach(() => {
    adapter = new ZestAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("zest");
  });

  describe("healthCheck", () => {
    it("returns true when API responds ok", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 200 }));
      const result = await adapter.healthCheck({
        baseUrl: "https://zest.example.com",
        apiKey: "test-key",
      });
      expect(result).toBe(true);
      expect(fetch).toHaveBeenCalledWith(
        "https://zest.example.com/api/health",
        { headers: { "x-api-key": "test-key" } },
      );
    });

    it("returns false on error", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 500 }));
      const result = await adapter.healthCheck({
        baseUrl: "https://zest.example.com",
        apiKey: "key",
      });
      expect(result).toBe(false);
    });

    it("returns false when fetch throws", async () => {
      vi.mocked(fetch).mockRejectedValue(new Error("Network error"));
      const result = await adapter.healthCheck({
        baseUrl: "https://zest.example.com",
        apiKey: "key",
      });
      expect(result).toBe(false);
    });
  });

  describe("callTool", () => {
    const creds = { baseUrl: "https://zest.example.com", apiKey: "test-key" };

    describe("createRequest", () => {
      it("creates a request and returns request ID", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response(JSON.stringify({ id: "req-123" })),
        );

        const result = await adapter.callTool(
          "createRequest",
          { prompt: "Create a one-pager about AI consulting" },
          creds,
        );

        expect(result).toEqual({ requestId: "req-123" });
        expect(fetch).toHaveBeenCalledWith(
          "https://zest.example.com/api/requests",
          expect.objectContaining({
            method: "POST",
            headers: expect.objectContaining({
              "x-api-key": "test-key",
              "Content-Type": "application/json",
            }),
          }),
        );
      });

      it("strips HTML from prompt text", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response(JSON.stringify({ id: "req-1" })),
        );

        await adapter.callTool(
          "createRequest",
          { prompt: "<b>Bold</b> text <script>bad</script>" },
          creds,
        );

        const body = JSON.parse(
          (vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string,
        );
        expect(body.prompt).toBe("Bold text bad");
      });

      it("rejects prompts exceeding 5000 chars", async () => {
        const longPrompt = "x".repeat(5001);
        await expect(
          adapter.callTool("createRequest", { prompt: longPrompt }, creds),
        ).rejects.toThrow("exceeds maximum length");
      });

      it("throws on API error", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response("Bad Request", { status: 400 }),
        );
        await expect(
          adapter.callTool(
            "createRequest",
            { prompt: "test" },
            creds,
          ),
        ).rejects.toThrow("Zest API error: 400");
      });
    });

    describe("getRequestStatus", () => {
      it("returns status for a request", async () => {
        const statusData = { status: "completed", documentUrl: "https://..." };
        vi.mocked(fetch).mockResolvedValue(
          new Response(JSON.stringify(statusData)),
        );

        const result = await adapter.callTool(
          "getRequestStatus",
          { requestId: "req-123" },
          creds,
        );

        expect(result).toEqual(statusData);
        expect(fetch).toHaveBeenCalledWith(
          "https://zest.example.com/api/requests/req-123",
          expect.objectContaining({
            headers: expect.objectContaining({ "x-api-key": "test-key" }),
          }),
        );
      });
    });

    describe("approveAndGetPdf", () => {
      it("approves and returns PDF URL when approve returns completed", async () => {
        // POST /api/approve returns completed immediately
        vi.mocked(fetch).mockResolvedValueOnce(
          new Response(JSON.stringify({ status: "approved" })),
        );
        // First poll: completed with downloadUrl
        vi.mocked(fetch).mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              status: "completed",
              downloadUrl: "https://zest.example.com/signed/pdf-123",
            }),
          ),
        );

        const result = await adapter.callTool(
          "approveAndGetPdf",
          { requestId: "req-123", pollIntervalMs: 0 },
          creds,
        );

        expect(result).toEqual({
          downloadUrl: "https://zest.example.com/signed/pdf-123",
        });
        // approve call + 1 status poll
        expect(fetch).toHaveBeenCalledTimes(2);
      });

      it("polls until status is completed", async () => {
        // POST /api/approve
        vi.mocked(fetch).mockResolvedValueOnce(
          new Response(JSON.stringify({ status: "approved" })),
        );
        // Poll 1: processing
        vi.mocked(fetch).mockResolvedValueOnce(
          new Response(JSON.stringify({ status: "processing" })),
        );
        // Poll 2: completed
        vi.mocked(fetch).mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              status: "completed",
              downloadUrl: "https://zest.example.com/signed/pdf-456",
            }),
          ),
        );

        const result = await adapter.callTool(
          "approveAndGetPdf",
          { requestId: "req-123", pollIntervalMs: 0 },
          creds,
        );

        expect(result).toEqual({
          downloadUrl: "https://zest.example.com/signed/pdf-456",
        });
        // approve + 2 polls
        expect(fetch).toHaveBeenCalledTimes(3);
      });

      it("throws timeout after max poll attempts", async () => {
        // POST /api/approve
        vi.mocked(fetch).mockResolvedValueOnce(
          new Response(JSON.stringify({ status: "approved" })),
        );
        // All polls return processing — use implementation to create fresh Response each call
        vi.mocked(fetch).mockImplementation(() =>
          Promise.resolve(new Response(JSON.stringify({ status: "processing" }))),
        );

        await expect(
          adapter.callTool(
            "approveAndGetPdf",
            { requestId: "req-123", maxPollAttempts: 3, pollIntervalMs: 0 },
            creds,
          ),
        ).rejects.toThrow("timed out");
      });

      it("throws on API error during approve", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response("Server Error", { status: 500 }),
        );
        await expect(
          adapter.callTool("approveAndGetPdf", { requestId: "req-123", pollIntervalMs: 0 }, creds),
        ).rejects.toThrow("Zest API error: 500");
      });
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown",
      );
    });
  });

  describe("getAvailableTools", () => {
    it("returns three tool definitions", () => {
      expect(adapter.getAvailableTools()).toHaveLength(3);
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
      expect(names).toContain("createRequest");
      expect(names).toContain("getRequestStatus");
      expect(names).toContain("approveAndGetPdf");
    });
  });
});
