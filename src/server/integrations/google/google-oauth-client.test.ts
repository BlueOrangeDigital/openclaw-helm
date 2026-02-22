import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GoogleOAuthClientImpl } from "./google-oauth-client";
import type { GoogleOAuthClient } from "./google-oauth-client";

describe("GoogleOAuthClientImpl", () => {
  let client: GoogleOAuthClient;
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    client = new GoogleOAuthClientImpl("client_id", "client_secret");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("refreshAccessToken", () => {
    it("exchanges refresh token for new access token", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () =>
          Promise.resolve({
            access_token: "new_access_token",
            expires_in: 3600,
          }),
      });

      const result = await client.refreshAccessToken("refresh_token_123");

      expect(mockFetch).toHaveBeenCalledWith(
        "https://oauth2.googleapis.com/token",
        expect.objectContaining({
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
        }),
      );
      expect(result.accessToken).toBe("new_access_token");
      expect(result.expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000));
    });

    it("throws on token refresh failure", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
        statusText: "Bad Request",
      });

      await expect(
        client.refreshAccessToken("bad_refresh"),
      ).rejects.toThrow("Token refresh failed: 400");
    });

    it("throws when response missing access_token", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ expires_in: 3600 }),
      });

      await expect(
        client.refreshAccessToken("refresh_token"),
      ).rejects.toThrow("Token refresh returned no access_token");
    });
  });
});
