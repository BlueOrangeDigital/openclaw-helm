import { BaseAdapter, type ToolDefinition } from "../base-adapter";
import { fetchWithRetry } from "../fetch-with-retry";

const LUMA_BASE_URL = "https://api.lu.ma/public/v1";

// Common IANA timezones for validation (not exhaustive, but covers major zones)
const VALID_TIMEZONES = new Set(Intl.supportedValuesOf("timeZone"));

function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, "");
}

export class LumaAdapter extends BaseAdapter {
  readonly name = "luma";

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      const response = await fetchWithRetry(`${LUMA_BASE_URL}/user/get-self`, {
        headers: { "x-luma-api-key": credentials.apiKey },
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async callTool(
    method: string,
    params: Record<string, unknown>,
    credentials?: Record<string, string>,
  ): Promise<unknown> {
    const creds = credentials ?? {};
    switch (method) {
      case "createEvent":
        return this.createEvent(params, creds);
      case "getEvent":
        return this.getEvent(params.eventId as string, creds);
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "createEvent",
        description:
          "Creates a Luma event with title, description, date, location, and timezone. Returns event ID and registration URL.",
        inputSchema: {
          type: "object",
          properties: {
            name: { type: "string", description: "Event title" },
            description: { type: "string", description: "Event description (plain text, HTML will be stripped)" },
            start_at: { type: "string", description: "Start time in ISO 8601 format" },
            end_at: { type: "string", description: "End time in ISO 8601 format (optional)" },
            timezone: { type: "string", description: "IANA timezone (e.g., 'America/New_York')" },
            geo_address_json: {
              type: "object",
              description: "Location object with address, city, region fields",
            },
          },
          required: ["name", "description", "start_at", "timezone"],
        },
      },
      {
        name: "getEvent",
        description: "Fetches event details by event ID.",
        inputSchema: {
          type: "object",
          properties: {
            eventId: { type: "string", description: "The Luma event API ID" },
          },
          required: ["eventId"],
        },
      },
    ];
  }

  private async createEvent(
    params: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<{ eventId: string; registrationUrl: string }> {
    const timezone = params.timezone as string;
    if (!VALID_TIMEZONES.has(timezone)) {
      throw new Error(`Invalid timezone: ${timezone}`);
    }

    const body: Record<string, unknown> = {
      name: params.name,
      description: stripHtml(params.description as string),
      start_at: params.start_at,
      timezone,
    };
    if (params.end_at) body.end_at = params.end_at;
    if (params.geo_address_json) body.geo_address_json = params.geo_address_json;

    const response = await fetchWithRetry(`${LUMA_BASE_URL}/event/create`, {
      method: "POST",
      headers: {
        "x-luma-api-key": credentials.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Luma API error: ${response.status} - ${errorBody}`);
    }

    const data = (await response.json()) as {
      event: { api_id: string; url: string };
    };
    return {
      eventId: data.event.api_id,
      registrationUrl: data.event.url,
    };
  }

  private async getEvent(
    eventId: string,
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetchWithRetry(
      `${LUMA_BASE_URL}/event/get?api_id=${encodeURIComponent(eventId)}`,
      {
        headers: { "x-luma-api-key": credentials.apiKey },
      },
    );

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Luma API error: ${response.status} - ${errorBody}`);
    }

    return response.json();
  }
}
