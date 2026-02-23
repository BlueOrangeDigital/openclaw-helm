import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * We cannot re-import a module that validates at import time without
 * isolating each test. We use vi.importActual to grab the module freshly
 * via dynamic import after adjusting process.env.
 */

const VALID_ENV = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  NEXTAUTH_SECRET: "super-secret-value",
  GOOGLE_CLIENT_ID: "google-client-id",
  GOOGLE_CLIENT_SECRET: "google-client-secret",
  NEXTAUTH_URL: "http://localhost:3000",
};

function envWithout(key: keyof typeof VALID_ENV) {
  const copy = { ...VALID_ENV };
  delete copy[key];
  return copy;
}

let originalEnv: NodeJS.ProcessEnv;

beforeEach(() => {
  originalEnv = { ...process.env };
  vi.resetModules();
});

afterEach(() => {
  process.env = originalEnv;
});

function clearAndSet(partial: Record<string, string>) {
  for (const key of Object.keys(VALID_ENV)) {
    delete process.env[key];
  }
  Object.assign(process.env, partial);
}

describe("env validation", () => {
  it("parses successfully when all required vars are present", async () => {
    Object.assign(process.env, VALID_ENV);

    const { env } = await import("./env");

    expect(env.DATABASE_URL).toBe(VALID_ENV.DATABASE_URL);
    expect(env.NEXTAUTH_SECRET).toBe(VALID_ENV.NEXTAUTH_SECRET);
    expect(env.GOOGLE_CLIENT_ID).toBe(VALID_ENV.GOOGLE_CLIENT_ID);
    expect(env.GOOGLE_CLIENT_SECRET).toBe(VALID_ENV.GOOGLE_CLIENT_SECRET);
    expect(env.NEXTAUTH_URL).toBe(VALID_ENV.NEXTAUTH_URL);
  });

  it("throws when DATABASE_URL is missing", async () => {
    clearAndSet(envWithout("DATABASE_URL"));

    await expect(import("./env")).rejects.toThrow(
      "Environment variable validation failed"
    );
  });

  it("throws when NEXTAUTH_SECRET is missing", async () => {
    clearAndSet(envWithout("NEXTAUTH_SECRET"));

    await expect(import("./env")).rejects.toThrow(
      "Environment variable validation failed"
    );
  });

  it("throws when GOOGLE_CLIENT_ID is missing", async () => {
    clearAndSet(envWithout("GOOGLE_CLIENT_ID"));

    await expect(import("./env")).rejects.toThrow(
      "Environment variable validation failed"
    );
  });

  it("throws when GOOGLE_CLIENT_SECRET is missing", async () => {
    clearAndSet(envWithout("GOOGLE_CLIENT_SECRET"));

    await expect(import("./env")).rejects.toThrow(
      "Environment variable validation failed"
    );
  });

  it("throws when NEXTAUTH_URL is missing", async () => {
    clearAndSet(envWithout("NEXTAUTH_URL"));

    await expect(import("./env")).rejects.toThrow(
      "Environment variable validation failed"
    );
  });

  it("throws when NEXTAUTH_URL is not a valid URL", async () => {
    clearAndSet({ ...VALID_ENV, NEXTAUTH_URL: "not-a-url" });

    await expect(import("./env")).rejects.toThrow(
      "Environment variable validation failed"
    );
  });

  it("includes optional vars when present", async () => {
    Object.assign(process.env, {
      ...VALID_ENV,
      CREDENTIAL_ENCRYPTION_KEY: "a".repeat(64),
      REDIS_URL: "redis://localhost:6379",
    });

    const { env } = await import("./env");

    expect(env.CREDENTIAL_ENCRYPTION_KEY).toBe("a".repeat(64));
    expect(env.REDIS_URL).toBe("redis://localhost:6379");
  });

  it("succeeds when optional vars are absent", async () => {
    delete process.env.CREDENTIAL_ENCRYPTION_KEY;
    delete process.env.REDIS_URL;
    Object.assign(process.env, VALID_ENV);

    const { env } = await import("./env");

    expect(env.CREDENTIAL_ENCRYPTION_KEY).toBeUndefined();
    expect(env.REDIS_URL).toBeUndefined();
  });
});
