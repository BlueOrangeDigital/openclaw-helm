import { describe, it, expect, vi, beforeEach } from "vitest";
import { validateSlackConfigToken } from "./slack-api";

const mockFetch = vi.fn();
global.fetch = mockFetch;

describe("validateSlackConfigToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns team_id and team on successful auth.test", async () => {
    mockFetch.mockResolvedValue({
      json: async () => ({
        ok: true,
        team_id: "T12345",
        team: "My Workspace",
      }),
    });

    const result = await validateSlackConfigToken("xoxe.xoxp-1-abc123");

    expect(result).toEqual({
      team_id: "T12345",
      team: "My Workspace",
    });
    expect(mockFetch).toHaveBeenCalledWith(
      "https://slack.com/api/auth.test",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer xoxe.xoxp-1-abc123",
          "Content-Type": "application/json",
        },
      },
    );
  });

  it("throws with error message when Slack API returns ok: false", async () => {
    mockFetch.mockResolvedValue({
      json: async () => ({
        ok: false,
        error: "invalid_auth",
      }),
    });

    await expect(
      validateSlackConfigToken("xoxe.xoxp-bad-token"),
    ).rejects.toThrow("invalid_auth");
  });

  it("throws with unknown_error when Slack API returns ok: false without error", async () => {
    mockFetch.mockResolvedValue({
      json: async () => ({
        ok: false,
      }),
    });

    await expect(
      validateSlackConfigToken("xoxe.xoxp-bad-token"),
    ).rejects.toThrow("unknown_error");
  });
});
