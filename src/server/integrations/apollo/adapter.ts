import { BaseAdapter, ToolDefinition } from "../base-adapter";

export class ApolloAdapter extends BaseAdapter {
  readonly name = "apollo";
  private credentials: Record<string, string> = {};

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      this.credentials = credentials;
      const response = await fetch("https://api.apollo.io/v1/auth/health", {
        headers: {
          "X-Api-Key": credentials.apiKey,
        },
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async callTool(method: string, params: Record<string, unknown>, _credentials?: Record<string, string>): Promise<unknown> {
    switch (method) {
      case "searchPeople":
        return this.searchPeople(params.query as string);
      case "enrichCompany":
        return this.enrichCompany(params.domain as string);
      case "createContact":
        return this.createContact(params.data as Record<string, unknown>);
      case "manageSequence":
        return this.manageSequence(
          params.action as string,
          params.params as Record<string, unknown>,
        );
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "searchPeople",
        description: "Search for people in Apollo database",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query for finding people" },
          },
          required: ["query"],
        },
      },
      {
        name: "enrichCompany",
        description: "Enrich company data by domain",
        inputSchema: {
          type: "object",
          properties: {
            domain: { type: "string", description: "Company domain to enrich" },
          },
          required: ["domain"],
        },
      },
      {
        name: "createContact",
        description: "Create a new contact in Apollo",
        inputSchema: {
          type: "object",
          properties: {
            data: { type: "object", description: "Contact data" },
          },
          required: ["data"],
        },
      },
      {
        name: "manageSequence",
        description: "Manage an Apollo sequence (start, stop, pause)",
        inputSchema: {
          type: "object",
          properties: {
            action: { type: "string", description: "Sequence action (start, stop, pause)" },
            params: { type: "object", description: "Action parameters" },
          },
          required: ["action", "params"],
        },
      },
    ];
  }

  private async searchPeople(query: string): Promise<unknown> {
    const response = await fetch("https://api.apollo.io/v1/mixed_people/search", {
      method: "POST",
      headers: {
        "X-Api-Key": this.credentials.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q_keywords: query }),
    });
    if (!response.ok) throw new Error(`Apollo API error: ${response.status}`);
    return response.json();
  }

  private async enrichCompany(domain: string): Promise<unknown> {
    const response = await fetch("https://api.apollo.io/v1/organizations/enrich", {
      method: "GET",
      headers: {
        "X-Api-Key": this.credentials.apiKey,
        "Content-Type": "application/json",
      },
    });
    if (!response.ok) throw new Error(`Apollo API error: ${response.status}`);
    const data = await response.json();
    return { ...data, domain };
  }

  private async createContact(data: Record<string, unknown>): Promise<unknown> {
    const response = await fetch("https://api.apollo.io/v1/contacts", {
      method: "POST",
      headers: {
        "X-Api-Key": this.credentials.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error(`Apollo API error: ${response.status}`);
    return response.json();
  }

  private async manageSequence(
    action: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    const response = await fetch(`https://api.apollo.io/v1/emailer_campaigns/${action}`, {
      method: "POST",
      headers: {
        "X-Api-Key": this.credentials.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(params),
    });
    if (!response.ok) throw new Error(`Apollo API error: ${response.status}`);
    return response.json();
  }
}
