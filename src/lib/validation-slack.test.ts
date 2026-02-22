import { describe, it, expect } from "vitest";
import {
  SlackWorkspaceConfigSchema,
  SlackOAuthCallbackSchema,
  SlackEventPayloadSchema,
} from "./validation";

describe("SlackWorkspaceConfigSchema", () => {
  it("accepts valid config token + refresh token", () => {
    const result = SlackWorkspaceConfigSchema.safeParse({
      configToken: "xoxe.xoxp-1-abc123",
      refreshToken: "xoxe-1-abc123",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty config token", () => {
    const result = SlackWorkspaceConfigSchema.safeParse({
      configToken: "",
      refreshToken: "xoxe-1-abc123",
    });
    expect(result.success).toBe(false);
  });
});

describe("SlackOAuthCallbackSchema", () => {
  it("accepts valid code + state", () => {
    const result = SlackOAuthCallbackSchema.safeParse({
      code: "abc123",
      state: "deadbeef01234567deadbeef01234567",
    });
    expect(result.success).toBe(true);
  });

  it("rejects missing state", () => {
    const result = SlackOAuthCallbackSchema.safeParse({ code: "abc123" });
    expect(result.success).toBe(false);
  });
});

describe("SlackEventPayloadSchema", () => {
  it("accepts url_verification challenge", () => {
    const result = SlackEventPayloadSchema.safeParse({
      type: "url_verification",
      challenge: "test-challenge-string",
    });
    expect(result.success).toBe(true);
  });

  it("accepts event_callback with message event", () => {
    const result = SlackEventPayloadSchema.safeParse({
      type: "event_callback",
      api_app_id: "A123",
      team_id: "T123",
      event: {
        type: "message",
        user: "U123",
        text: "Hello Jason",
        channel: "C123",
        ts: "1705894800.000100",
        thread_ts: "1705894800.000001",
      },
    });
    expect(result.success).toBe(true);
  });

  it("accepts message event without thread_ts (new thread)", () => {
    const result = SlackEventPayloadSchema.safeParse({
      type: "event_callback",
      api_app_id: "A123",
      team_id: "T123",
      event: {
        type: "message",
        user: "U123",
        text: "Hello",
        channel: "C123",
        ts: "1705894800.000100",
      },
    });
    expect(result.success).toBe(true);
  });
});
