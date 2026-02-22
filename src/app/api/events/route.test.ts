import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn().mockResolvedValue({ user: { id: "user_1", role: "OWNER" } }),
}));

vi.mock("@/server/services/event-emitter", () => {
  const subscribeMock = vi.fn(() => vi.fn());
  return {
    eventEmitter: {
      subscribe: subscribeMock,
    },
  };
});

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { eventEmitter } from "@/server/services/event-emitter";
import type { AppEvent } from "@/server/services/event-emitter";

describe("GET /api/events", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireAuth).mockResolvedValue({ user: { id: "user_1", role: "OWNER", name: "Test", email: "test@test.com" }, expires: "" });
  });

  it("returns 401 when not authenticated", async () => {
    vi.mocked(requireAuth).mockRejectedValueOnce(new Error("Unauthorized"));

    const request = new Request("http://localhost/api/events");
    const response = await GET(request);

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body).toEqual({ error: "Unauthorized" });
  });

  it("returns Response with correct headers", async () => {
    const request = new Request("http://localhost/api/events?channel=agents");
    const response = await GET(request);

    expect(response.headers.get("Content-Type")).toBe("text/event-stream");
    expect(response.headers.get("Cache-Control")).toBe("no-cache");
    expect(response.headers.get("Connection")).toBe("keep-alive");
  });

  it("the response body is a ReadableStream", async () => {
    const request = new Request("http://localhost/api/events");
    const response = await GET(request);

    expect(response.body).toBeInstanceOf(ReadableStream);
  });

  it("defaults channel to 'all' when not specified", async () => {
    const request = new Request("http://localhost/api/events");
    await GET(request);

    expect(eventEmitter.subscribe).toHaveBeenCalledWith(
      "all",
      expect.any(Function)
    );
  });

  it("subscribes to the specified channel", async () => {
    const request = new Request(
      "http://localhost/api/events?channel=approvals"
    );
    await GET(request);

    expect(eventEmitter.subscribe).toHaveBeenCalledWith(
      "approvals",
      expect.any(Function)
    );
  });

  it("enqueues SSE-formatted data when events are emitted", async () => {
    const subscribeMock = vi.mocked(eventEmitter.subscribe);
    let capturedCallback: ((event: AppEvent) => void) | undefined;

    subscribeMock.mockImplementation((_channel, callback) => {
      capturedCallback = callback;
      return vi.fn();
    });

    const request = new Request("http://localhost/api/events");
    const response = await GET(request);

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();

    const event: AppEvent = {
      type: "agent_state_change",
      data: { agentId: "a1" },
      timestamp: "2026-01-01T00:00:00.000Z",
    };

    capturedCallback!(event);

    const { value } = await reader.read();
    const text = decoder.decode(value);

    expect(text).toBe(`data: ${JSON.stringify(event)}\n\n`);
  });
});
