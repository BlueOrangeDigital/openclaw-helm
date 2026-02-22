import { BaseAdapter, ToolDefinition } from "../base-adapter";

export class ClaudeCodeAdapter extends BaseAdapter {
  readonly name = "claude-code";

  private getHeaders(credentials: Record<string, string>) {
    return {
      "x-api-key": credentials.serviceApiKey,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    };
  }

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    // Check if key is provided from env or credentials
    const apiKey = credentials.serviceApiKey || process.env.ANTHROPIC_API_KEY;
    if (!apiKey) return false;

    try {
      // Validate the key by making a minimal API call to Anthropic
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "claude-haiku-4-5-20251001",
          max_tokens: 1,
          messages: [{ role: "user", content: "hi" }],
        }),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  private getBaseUrl(credentials: Record<string, string>): string {
    return credentials.baseUrl || process.env.HELM_API_URL || "https://helm.blueorange.dev/api/claude-code";
  }

  async callTool(method: string, params: Record<string, unknown>, credentials?: Record<string, string>): Promise<unknown> {
    const creds = credentials ?? {};
    switch (method) {
      case "generateAsset":
        return this.generateAsset(
          params.type as string,
          params.params as Record<string, unknown>,
          creds,
        );
      case "deployLandingPage":
        return this.deployLandingPage(
          params.content as string,
          params.styling as Record<string, unknown>,
          creds,
        );
      case "generateOnePager":
        return this.generateOnePager(params.prompt as string, creds);
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "generateAsset",
        description: "Generate a marketing or sales asset using Claude Code",
        inputSchema: {
          type: "object",
          properties: {
            type: {
              type: "string",
              description: "Asset type (email, proposal, slide-deck, etc.)",
            },
            params: {
              type: "object",
              description: "Generation parameters",
            },
          },
          required: ["type", "params"],
        },
      },
      {
        name: "deployLandingPage",
        description: "Deploy a landing page with given content and styling",
        inputSchema: {
          type: "object",
          properties: {
            content: { type: "string", description: "Page content (HTML or markdown)" },
            styling: { type: "object", description: "Styling configuration" },
          },
          required: ["content", "styling"],
        },
      },
      {
        name: "generateOnePager",
        description: "Generate a one-pager document from a prompt",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "Description of the one-pager to generate",
            },
          },
          required: ["prompt"],
        },
      },
    ];
  }

  private async generateAsset(
    type: string,
    params: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetch(`${this.getBaseUrl(credentials)}/generate-asset`, {
      method: "POST",
      headers: this.getHeaders(credentials),
      body: JSON.stringify({ type, params }),
    });
    if (!response.ok) throw new Error(`Claude Code API error: ${response.status}`);
    return response.json();
  }

  private async deployLandingPage(
    content: string,
    styling: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetch(`${this.getBaseUrl(credentials)}/deploy-landing-page`, {
      method: "POST",
      headers: this.getHeaders(credentials),
      body: JSON.stringify({ content, styling }),
    });
    if (!response.ok) throw new Error(`Claude Code API error: ${response.status}`);
    return response.json();
  }

  private async generateOnePager(prompt: string, credentials: Record<string, string>): Promise<unknown> {
    const response = await fetch(`${this.getBaseUrl(credentials)}/generate-one-pager`, {
      method: "POST",
      headers: this.getHeaders(credentials),
      body: JSON.stringify({ prompt }),
    });
    if (!response.ok) throw new Error(`Claude Code API error: ${response.status}`);
    return response.json();
  }
}
