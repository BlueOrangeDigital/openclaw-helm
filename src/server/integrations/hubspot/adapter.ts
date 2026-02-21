import { BaseAdapter, ToolDefinition } from "../base-adapter";

export class HubSpotAdapter extends BaseAdapter {
  readonly name = "hubspot";
  private credentials: Record<string, string> = {};

  private get headers() {
    return {
      Authorization: `Bearer ${this.credentials.accessToken}`,
      "Content-Type": "application/json",
    };
  }

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      this.credentials = credentials;
      const response = await fetch("https://api.hubapi.com/crm/v3/objects/contacts?limit=1", {
        headers: this.headers,
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async callTool(method: string, params: Record<string, unknown>, credentials?: Record<string, string>): Promise<unknown> {
    if (credentials) this.credentials = credentials;
    switch (method) {
      case "createContact":
        return this.createContact(params.data as Record<string, unknown>);
      case "updateContact":
        return this.updateContact(params.id as string, params.data as Record<string, unknown>);
      case "getContact":
        return this.getContact(params.id as string);
      case "createCompany":
        return this.createCompany(params.data as Record<string, unknown>);
      case "updateCompany":
        return this.updateCompany(params.id as string, params.data as Record<string, unknown>);
      case "createDeal":
        return this.createDeal(params.data as Record<string, unknown>);
      case "updateDeal":
        return this.updateDeal(params.id as string, params.data as Record<string, unknown>);
      case "enrollInSequence":
        return this.enrollInSequence(params.contactId as string, params.sequenceId as string);
      case "getEngagementMetrics":
        return this.getEngagementMetrics(params.contactId as string);
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "createContact",
        description: "Create a new contact in HubSpot",
        inputSchema: {
          type: "object",
          properties: {
            data: { type: "object", description: "Contact properties" },
          },
          required: ["data"],
        },
      },
      {
        name: "updateContact",
        description: "Update an existing HubSpot contact",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string", description: "Contact ID" },
            data: { type: "object", description: "Properties to update" },
          },
          required: ["id", "data"],
        },
      },
      {
        name: "getContact",
        description: "Get a HubSpot contact by ID",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string", description: "Contact ID" },
          },
          required: ["id"],
        },
      },
      {
        name: "createCompany",
        description: "Create a new company in HubSpot",
        inputSchema: {
          type: "object",
          properties: {
            data: { type: "object", description: "Company properties" },
          },
          required: ["data"],
        },
      },
      {
        name: "updateCompany",
        description: "Update an existing HubSpot company",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string", description: "Company ID" },
            data: { type: "object", description: "Properties to update" },
          },
          required: ["id", "data"],
        },
      },
      {
        name: "createDeal",
        description: "Create a new deal in HubSpot",
        inputSchema: {
          type: "object",
          properties: {
            data: { type: "object", description: "Deal properties" },
          },
          required: ["data"],
        },
      },
      {
        name: "updateDeal",
        description: "Update an existing HubSpot deal",
        inputSchema: {
          type: "object",
          properties: {
            id: { type: "string", description: "Deal ID" },
            data: { type: "object", description: "Properties to update" },
          },
          required: ["id", "data"],
        },
      },
      {
        name: "enrollInSequence",
        description: "Enroll a contact in a HubSpot sequence",
        inputSchema: {
          type: "object",
          properties: {
            contactId: { type: "string", description: "Contact ID" },
            sequenceId: { type: "string", description: "Sequence ID" },
          },
          required: ["contactId", "sequenceId"],
        },
      },
      {
        name: "getEngagementMetrics",
        description: "Get engagement metrics for a contact",
        inputSchema: {
          type: "object",
          properties: {
            contactId: { type: "string", description: "Contact ID" },
          },
          required: ["contactId"],
        },
      },
    ];
  }

  private async createContact(data: Record<string, unknown>): Promise<unknown> {
    const response = await fetch("https://api.hubapi.com/crm/v3/objects/contacts", {
      method: "POST",
      headers: this.headers,
      body: JSON.stringify({ properties: data }),
    });
    if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`);
    return response.json();
  }

  private async updateContact(
    id: string,
    data: Record<string, unknown>,
  ): Promise<unknown> {
    const response = await fetch(`https://api.hubapi.com/crm/v3/objects/contacts/${id}`, {
      method: "PATCH",
      headers: this.headers,
      body: JSON.stringify({ properties: data }),
    });
    if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`);
    return response.json();
  }

  private async getContact(id: string): Promise<unknown> {
    const response = await fetch(`https://api.hubapi.com/crm/v3/objects/contacts/${id}`, {
      headers: this.headers,
    });
    if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`);
    return response.json();
  }

  private async createCompany(data: Record<string, unknown>): Promise<unknown> {
    const response = await fetch("https://api.hubapi.com/crm/v3/objects/companies", {
      method: "POST",
      headers: this.headers,
      body: JSON.stringify({ properties: data }),
    });
    if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`);
    return response.json();
  }

  private async updateCompany(
    id: string,
    data: Record<string, unknown>,
  ): Promise<unknown> {
    const response = await fetch(`https://api.hubapi.com/crm/v3/objects/companies/${id}`, {
      method: "PATCH",
      headers: this.headers,
      body: JSON.stringify({ properties: data }),
    });
    if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`);
    return response.json();
  }

  private async createDeal(data: Record<string, unknown>): Promise<unknown> {
    const response = await fetch("https://api.hubapi.com/crm/v3/objects/deals", {
      method: "POST",
      headers: this.headers,
      body: JSON.stringify({ properties: data }),
    });
    if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`);
    return response.json();
  }

  private async updateDeal(
    id: string,
    data: Record<string, unknown>,
  ): Promise<unknown> {
    const response = await fetch(`https://api.hubapi.com/crm/v3/objects/deals/${id}`, {
      method: "PATCH",
      headers: this.headers,
      body: JSON.stringify({ properties: data }),
    });
    if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`);
    return response.json();
  }

  private async enrollInSequence(
    contactId: string,
    sequenceId: string,
  ): Promise<unknown> {
    const response = await fetch(
      "https://api.hubapi.com/automation/v3/sequences/enrollments",
      {
        method: "POST",
        headers: this.headers,
        body: JSON.stringify({ contactId, sequenceId }),
      },
    );
    if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`);
    return response.json();
  }

  private async getEngagementMetrics(contactId: string): Promise<unknown> {
    const response = await fetch(
      `https://api.hubapi.com/crm/v3/objects/contacts/${contactId}/engagements`,
      {
        headers: this.headers,
      },
    );
    if (!response.ok) throw new Error(`HubSpot API error: ${response.status}`);
    return response.json();
  }
}
