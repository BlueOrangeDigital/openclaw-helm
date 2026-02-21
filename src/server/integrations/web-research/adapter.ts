import { BaseAdapter, ToolDefinition } from "../base-adapter";

export class WebResearchAdapter extends BaseAdapter {
  readonly name = "web-research";
  private credentials: Record<string, string> = {};

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      this.credentials = credentials;
      // Web research is a built-in capability, always available
      return true;
    } catch {
      return false;
    }
  }

  async callTool(method: string, params: Record<string, unknown>, _credentials?: Record<string, string>): Promise<unknown> {
    switch (method) {
      case "search":
        return this.search(params.query as string);
      case "extractContent":
        return this.extractContent(params.url as string);
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "search",
        description: "Search the web for information",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query" },
          },
          required: ["query"],
        },
      },
      {
        name: "extractContent",
        description: "Extract content from a web page URL",
        inputSchema: {
          type: "object",
          properties: {
            url: { type: "string", description: "URL to extract content from" },
          },
          required: ["url"],
        },
      },
    ];
  }

  private async search(query: string): Promise<unknown> {
    const searchUrl = `https://api.search.bodi.dev/v1/search?q=${encodeURIComponent(query)}`;
    const response = await fetch(searchUrl, {
      headers: {
        "Content-Type": "application/json",
        ...(this.credentials.apiKey
          ? { Authorization: `Bearer ${this.credentials.apiKey}` }
          : {}),
      },
    });
    if (!response.ok) throw new Error(`Search API error: ${response.status}`);
    return response.json();
  }

  private async extractContent(url: string): Promise<unknown> {
    const response = await fetch(
      `https://api.search.bodi.dev/v1/extract?url=${encodeURIComponent(url)}`,
      {
        headers: {
          "Content-Type": "application/json",
          ...(this.credentials.apiKey
            ? { Authorization: `Bearer ${this.credentials.apiKey}` }
            : {}),
        },
      },
    );
    if (!response.ok) throw new Error(`Extract API error: ${response.status}`);
    return response.json();
  }
}
