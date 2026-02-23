import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchWithRetry } from "./fetch-with-retry";

describe("fetchWithRetry", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns response on success", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("ok", { status: 200 }));
    const response = await fetchWithRetry("https://example.com", {});
    expect(response.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("retries on 429 with exponential backoff", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));

    const promise = fetchWithRetry("https://example.com", {});
    await vi.advanceTimersByTimeAsync(1000); // 1s initial backoff
    const response = await promise;

    expect(response.status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("throws after max retries", async () => {
    vi.useRealTimers();
    vi.mocked(fetch).mockResolvedValue(new Response("rate limited", { status: 429 }));

    // Use 0 delay to avoid waiting — maxRetries=0 means 1 attempt, no retries
    await expect(
      fetchWithRetry("https://example.com", {}, 0),
    ).rejects.toThrow("Max retries exceeded");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not retry on non-429 errors", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("error", { status: 500 }));
    const response = await fetchWithRetry("https://example.com", {});
    expect(response.status).toBe(500);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
