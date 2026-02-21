import { BaseAdapter, ToolDefinition } from "../base-adapter";

export interface DateRange {
  startDate: string;
  endDate: string;
}

export class GoogleAnalyticsAdapter extends BaseAdapter {
  readonly name = "google-analytics";
  private credentials: Record<string, string> = {};

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      this.credentials = credentials;
      const response = await fetch(
        "https://analyticsdata.googleapis.com/v1beta/properties:runReport",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${credentials.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ limit: 1 }),
        },
      );
      return response.ok;
    } catch {
      return false;
    }
  }

  async callTool(method: string, params: Record<string, unknown>, credentials?: Record<string, string>): Promise<unknown> {
    if (credentials) this.credentials = credentials;
    switch (method) {
      case "getPageMetrics":
        return this.getPageMetrics(params.pageUrl as string, params.dateRange as DateRange);
      case "getCampaignMetrics":
        return this.getCampaignMetrics(params.campaignId as string);
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "getPageMetrics",
        description: "Get page-level metrics from Google Analytics",
        inputSchema: {
          type: "object",
          properties: {
            pageUrl: { type: "string", description: "The page URL to get metrics for" },
            dateRange: {
              type: "object",
              description: "Date range for the metrics",
              properties: {
                startDate: { type: "string", description: "Start date (YYYY-MM-DD)" },
                endDate: { type: "string", description: "End date (YYYY-MM-DD)" },
              },
              required: ["startDate", "endDate"],
            },
          },
          required: ["pageUrl", "dateRange"],
        },
      },
      {
        name: "getCampaignMetrics",
        description: "Get campaign-level metrics from Google Analytics",
        inputSchema: {
          type: "object",
          properties: {
            campaignId: { type: "string", description: "The campaign ID to get metrics for" },
          },
          required: ["campaignId"],
        },
      },
    ];
  }

  private async getPageMetrics(pageUrl: string, dateRange: DateRange): Promise<unknown> {
    const response = await fetch(
      "https://analyticsdata.googleapis.com/v1beta/properties:runReport",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.credentials.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: dateRange.startDate, endDate: dateRange.endDate }],
          dimensions: [{ name: "pagePath" }],
          metrics: [
            { name: "screenPageViews" },
            { name: "averageSessionDuration" },
            { name: "bounceRate" },
          ],
          dimensionFilter: {
            filter: {
              fieldName: "pagePath",
              stringFilter: { value: pageUrl },
            },
          },
        }),
      },
    );
    if (!response.ok) throw new Error(`Google Analytics API error: ${response.status}`);
    return response.json();
  }

  private async getCampaignMetrics(campaignId: string): Promise<unknown> {
    const response = await fetch(
      "https://analyticsdata.googleapis.com/v1beta/properties:runReport",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.credentials.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          dimensions: [{ name: "sessionCampaignId" }],
          metrics: [
            { name: "sessions" },
            { name: "conversions" },
            { name: "totalUsers" },
          ],
          dimensionFilter: {
            filter: {
              fieldName: "sessionCampaignId",
              stringFilter: { value: campaignId },
            },
          },
        }),
      },
    );
    if (!response.ok) throw new Error(`Google Analytics API error: ${response.status}`);
    return response.json();
  }
}
