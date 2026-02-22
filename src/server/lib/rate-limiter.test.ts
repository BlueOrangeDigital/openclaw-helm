import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { InMemoryRateLimiter } from "./rate-limiter";

describe("InMemoryRateLimiter", () => {
  let limiter: InMemoryRateLimiter;

  beforeEach(() => {
    vi.useFakeTimers();
    limiter = new InMemoryRateLimiter(3, 60 * 60 * 1000); // 3 per hour
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows requests under the limit", () => {
    expect(limiter.check("user_1").allowed).toBe(true);
    expect(limiter.check("user_1").allowed).toBe(true);
    expect(limiter.check("user_1").allowed).toBe(true);
  });

  it("blocks requests over the limit", () => {
    limiter.check("user_1");
    limiter.check("user_1");
    limiter.check("user_1");
    const result = limiter.check("user_1");
    expect(result.allowed).toBe(false);
    expect(result.retryAfterMs).toBeGreaterThan(0);
  });

  it("resets after the window expires", () => {
    limiter.check("user_1");
    limiter.check("user_1");
    limiter.check("user_1");
    expect(limiter.check("user_1").allowed).toBe(false);

    vi.advanceTimersByTime(60 * 60 * 1000 + 1);
    expect(limiter.check("user_1").allowed).toBe(true);
  });

  it("tracks users independently", () => {
    limiter.check("user_1");
    limiter.check("user_1");
    limiter.check("user_1");
    expect(limiter.check("user_1").allowed).toBe(false);
    expect(limiter.check("user_2").allowed).toBe(true);
  });
});
