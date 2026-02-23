export interface TokenRefreshResult {
  accessToken: string;
  expiresAt: number; // Unix epoch seconds
}

export interface GoogleOAuthClient {
  refreshAccessToken(refreshToken: string): Promise<TokenRefreshResult>;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";

export class GoogleOAuthClientImpl implements GoogleOAuthClient {
  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) {}

  async refreshAccessToken(
    refreshToken: string,
  ): Promise<TokenRefreshResult> {
    const body = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    });

    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new Error(`Token refresh failed: ${response.status}`);
    }

    const data = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
    };

    if (!data.access_token) {
      throw new Error("Token refresh returned no access_token");
    }

    return {
      accessToken: data.access_token,
      expiresAt: Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600),
    };
  }
}
