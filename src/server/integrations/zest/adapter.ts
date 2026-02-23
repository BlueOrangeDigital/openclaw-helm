import { BaseAdapter, type ToolDefinition } from "../base-adapter";
import { fetchWithRetry } from "../fetch-with-retry";

const MAX_PROMPT_LENGTH = 5000;

function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, "");
}

export class ZestAdapter extends BaseAdapter {
  readonly name = "zest";

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      const response = await fetchWithRetry(`${credentials.baseUrl}/api/health`, {
        headers: { "x-api-key": credentials.apiKey },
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
      case "createRequest":
        return this.createRequest(params, creds);
      case "getRequestStatus":
        return this.getRequestStatus(params.requestId as string, creds);
      case "approveAndGetPdf":
        return this.approveAndGetPdf(
          params.requestId as string,
          creds,
          params.maxPollAttempts as number | undefined,
          params.pollIntervalMs as number | undefined,
        );
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "createRequest",
        description:
          "Creates a one-pager generation request in Zest. Prompt text is validated (HTML stripped, max 5000 chars). Returns request ID.",
        inputSchema: {
          type: "object",
          properties: {
            prompt: {
              type: "string",
              description: "The prompt describing the one-pager content to generate",
            },
            assetIds: {
              type: "array",
              items: { type: "string" },
              description: "Optional asset IDs to include in the one-pager",
            },
          },
          required: ["prompt"],
        },
      },
      {
        name: "getRequestStatus",
        description:
          "Checks the status of a Zest generation request. Returns status and document availability.",
        inputSchema: {
          type: "object",
          properties: {
            requestId: { type: "string", description: "The Zest request ID" },
          },
          required: ["requestId"],
        },
      },
      {
        name: "approveAndGetPdf",
        description:
          "Approves a completed Zest request and returns a signed PDF download URL (7-day expiry).",
        inputSchema: {
          type: "object",
          properties: {
            requestId: { type: "string", description: "The Zest request ID to approve" },
          },
          required: ["requestId"],
        },
      },
    ];
  }

  private async createRequest(
    params: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<{ requestId: string }> {
    const rawPrompt = params.prompt as string;
    const prompt = stripHtml(rawPrompt);

    if (prompt.length > MAX_PROMPT_LENGTH) {
      throw new Error(
        `Prompt exceeds maximum length of ${MAX_PROMPT_LENGTH} characters`,
      );
    }

    const body: Record<string, unknown> = { prompt };
    if (params.assetIds) body.assetIds = params.assetIds;

    const response = await fetchWithRetry(`${credentials.baseUrl}/api/requests`, {
      method: "POST",
      headers: {
        "x-api-key": credentials.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Zest API error: ${response.status} - ${errorBody}`);
    }

    const data = (await response.json()) as { id: string };
    return { requestId: data.id };
  }

  private async getRequestStatus(
    requestId: string,
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetchWithRetry(
      `${credentials.baseUrl}/api/requests/${encodeURIComponent(requestId)}`,
      {
        headers: { "x-api-key": credentials.apiKey },
      },
    );

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Zest API error: ${response.status} - ${errorBody}`);
    }

    return response.json();
  }

  private async approveAndGetPdf(
    requestId: string,
    credentials: Record<string, string>,
    maxPollAttempts = 30,
    pollIntervalMs = 10_000,
  ): Promise<{ downloadUrl: string }> {
    // Step 1: POST approve
    const response = await fetchWithRetry(`${credentials.baseUrl}/api/approve`, {
      method: "POST",
      headers: {
        "x-api-key": credentials.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ requestId }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Zest API error: ${response.status} - ${errorBody}`);
    }

    // Step 2: Poll getRequestStatus until completed or timeout
    for (let attempt = 0; attempt < maxPollAttempts; attempt++) {
      const status = (await this.getRequestStatus(requestId, credentials)) as {
        status: string;
        downloadUrl?: string;
      };

      if (status.status === "completed" && status.downloadUrl) {
        // Note: do not log downloadUrl at DEBUG level (signed URL security)
        return { downloadUrl: status.downloadUrl };
      }

      if (status.status === "failed") {
        throw new Error(`Zest request ${requestId} failed`);
      }

      if (attempt < maxPollAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      }
    }

    throw new Error(
      `Zest request ${requestId} timed out after ${maxPollAttempts} poll attempts`,
    );
  }
}
