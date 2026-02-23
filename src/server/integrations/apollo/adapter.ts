import { BaseAdapter, ToolDefinition } from "../base-adapter";

export class ApolloAdapter extends BaseAdapter {
  readonly name = "apollo";

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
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

  async callTool(method: string, params: Record<string, unknown>, credentials?: Record<string, string>): Promise<unknown> {
    const creds = credentials ?? {};
    switch (method) {
      case "searchPeople":
        return this.searchPeople(params, creds);
      case "enrichCompany":
        return this.enrichCompany(params.domain as string, creds);
      case "createContact":
        return this.createContact(params.data as Record<string, unknown>, creds);
      case "manageSequence":
        return this.manageSequence(
          params.action as string,
          params.params as Record<string, unknown>,
          creds,
        );
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "searchPeople",
        description: "Search for people in Apollo database. Provide structured filters.",
        inputSchema: {
          type: "object",
          properties: {
            person_titles: {
              type: "array",
              items: { type: "string" },
              description: "Job titles to search for, e.g. [\"Operating Partner\", \"VP Sales\"]",
            },
            person_locations: {
              type: "array",
              items: { type: "string" },
              description: "Locations to filter by, e.g. [\"New York\", \"San Francisco\"]",
            },
            q_keywords: {
              type: "string",
              description: "General keyword search term",
            },
            person_seniorities: {
              type: "array",
              items: { type: "string" },
              description: "Seniority levels, e.g. [\"senior\", \"manager\", \"director\", \"vp\", \"c_suite\"]",
            },
            q_organization_domains: {
              type: "array",
              items: { type: "string" },
              description: "Company domains to filter by, e.g. [\"apollo.io\"]",
            },
            organization_industry_tag_ids: {
              type: "array",
              items: { type: "string" },
              description: "Industry tags to filter by",
            },
            per_page: {
              type: "number",
              description: "Number of results per page (default 10, max 100)",
            },
            page: {
              type: "number",
              description: "Page number (default 1)",
            },
          },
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

  private async searchPeople(params: Record<string, unknown>, credentials: Record<string, string>): Promise<unknown> {
    const body: Record<string, unknown> = {};
    if (params.person_titles) body.person_titles = params.person_titles;
    if (params.person_locations) body.person_locations = params.person_locations;
    if (params.q_keywords) body.q_keywords = params.q_keywords;
    if (params.person_seniorities) body.person_seniorities = params.person_seniorities;
    if (params.q_organization_domains) body.q_organization_domains = params.q_organization_domains;
    if (params.organization_industry_tag_ids) body.organization_industry_tag_ids = params.organization_industry_tag_ids;
    body.per_page = params.per_page ?? 10;
    body.page = params.page ?? 1;

    const response = await fetch("https://api.apollo.io/api/v1/mixed_people/api_search", {
      method: "POST",
      headers: {
        "X-Api-Key": credentials.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Apollo API error: ${response.status} - ${errorBody}`);
    }
    return response.json();
  }

  private async enrichCompany(domain: string, credentials: Record<string, string>): Promise<unknown> {
    const url = new URL("https://api.apollo.io/v1/organizations/enrich");
    url.searchParams.set("domain", domain);
    const response = await fetch(url.toString(), {
      method: "GET",
      headers: {
        "X-Api-Key": credentials.apiKey,
      },
    });
    if (!response.ok) throw new Error(`Apollo API error: ${response.status}`);
    return response.json();
  }

  private async createContact(data: Record<string, unknown>, credentials: Record<string, string>): Promise<unknown> {
    const response = await fetch("https://api.apollo.io/v1/contacts", {
      method: "POST",
      headers: {
        "X-Api-Key": credentials.apiKey,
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
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetch(`https://api.apollo.io/v1/emailer_campaigns/${action}`, {
      method: "POST",
      headers: {
        "X-Api-Key": credentials.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(params),
    });
    if (!response.ok) throw new Error(`Apollo API error: ${response.status}`);
    return response.json();
  }
}
