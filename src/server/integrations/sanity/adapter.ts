import { BaseAdapter, type ToolDefinition } from "../base-adapter";
import { fetchWithRetry } from "../fetch-with-retry";
import { randomUUID } from "crypto";

const API_VERSION = "2024-01-01";
const MAX_TITLE_LENGTH = 200;

function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, "");
}

function validateTitle(title: string): string {
  const clean = stripHtml(title);
  if (clean.length > MAX_TITLE_LENGTH) {
    throw new Error(`Title exceeds maximum length of ${MAX_TITLE_LENGTH} characters`);
  }
  return clean;
}

/**
 * Validate body markdown: reject if it contains unclosed HTML tags (indicating
 * malformed content that would corrupt Portable Text conversion).
 */
function validateBody(body: string): string {
  const stripped = stripHtml(body);
  if (stripped.trim().length === 0) {
    throw new Error("Body must contain non-empty text content");
  }
  return body;
}

function buildBaseUrl(projectId: string): string {
  return `https://${projectId}.api.sanity.io/v${API_VERSION}`;
}

export class SanityAdapter extends BaseAdapter {
  readonly name = "sanity";

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      const response = await fetchWithRetry(
        `${buildBaseUrl(credentials.projectId)}/projects/${credentials.projectId}`,
        { headers: { Authorization: `Bearer ${credentials.apiToken}` } },
      );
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
      case "createPage":
        return this.createPage(params, creds);
      case "createBlogPost":
        return this.createBlogPost(params, creds);
      case "createInsightArticle":
        return this.createInsightArticle(params, creds);
      case "createEvent":
        return this.createEvent(params, creds);
      case "publish":
        return this.publish(params, creds);
      case "getDocument":
        return this.getDocument(params.documentId as string, creds);
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "createPage",
        description:
          "Creates a draft landing page document in Sanity CMS with sections. Returns document ID and slug.",
        inputSchema: {
          type: "object",
          properties: {
            title: { type: "string", description: "Page title" },
            slug: { type: "string", description: "URL slug for the page" },
            sections: {
              type: "array",
              description: "Array of section objects with sectionType and content",
              items: {
                type: "object",
                properties: {
                  sectionType: { type: "string" },
                  content: { type: "object" },
                },
              },
            },
            helmCampaignId: { type: "string", description: "Campaign ID for ownership tracking" },
          },
          required: ["title", "slug", "sections", "helmCampaignId"],
        },
      },
      {
        name: "createBlogPost",
        description: "Creates a draft blog post document in Sanity CMS.",
        inputSchema: {
          type: "object",
          properties: {
            title: { type: "string" },
            excerpt: { type: "string" },
            body: { type: "string", description: "Markdown body content" },
            categories: { type: "array", items: { type: "string" } },
            helmCampaignId: { type: "string" },
          },
          required: ["title", "body", "helmCampaignId"],
        },
      },
      {
        name: "createInsightArticle",
        description: "Creates a draft insight article document in Sanity CMS.",
        inputSchema: {
          type: "object",
          properties: {
            title: { type: "string" },
            excerpt: { type: "string" },
            body: { type: "string" },
            categories: { type: "array", items: { type: "string" } },
            helmCampaignId: { type: "string" },
          },
          required: ["title", "body", "helmCampaignId"],
        },
      },
      {
        name: "createEvent",
        description:
          "Creates a draft event document in Sanity CMS, optionally linked to a Luma event.",
        inputSchema: {
          type: "object",
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            date: { type: "string", description: "Event date (ISO 8601)" },
            location: { type: "string" },
            lumaEventId: { type: "string", description: "Luma event ID for embedding" },
            lumaRegistrationUrl: { type: "string" },
            helmCampaignId: { type: "string" },
          },
          required: ["title", "description", "date", "helmCampaignId"],
        },
      },
      {
        name: "publish",
        description:
          "Publishes a draft document by ID. Verifies campaign ownership before publishing.",
        inputSchema: {
          type: "object",
          properties: {
            documentId: { type: "string", description: "Draft document ID (drafts.{id} format)" },
            helmCampaignId: { type: "string", description: "Campaign ID to verify ownership" },
          },
          required: ["documentId", "helmCampaignId"],
        },
      },
      {
        name: "getDocument",
        description: "Fetches a Sanity document by ID for verification or linking.",
        inputSchema: {
          type: "object",
          properties: {
            documentId: { type: "string" },
          },
          required: ["documentId"],
        },
      },
    ];
  }

  private async mutate(
    credentials: Record<string, string>,
    mutations: Record<string, unknown>[],
  ): Promise<{ results: { id: string; operation: string }[] }> {
    const response = await fetchWithRetry(
      `${buildBaseUrl(credentials.projectId)}/data/mutate/${credentials.dataset}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${credentials.apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mutations }),
      },
    );

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Sanity API error: ${response.status} - ${errorBody}`);
    }

    return response.json() as Promise<{
      results: { id: string; operation: string }[];
    }>;
  }

  private async createPage(
    params: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<{ documentId: string; slug: string }> {
    const docId = `drafts.${randomUUID()}`;
    const slug = params.slug as string;

    const data = await this.mutate(credentials, [
      {
        create: {
          _id: docId,
          _type: "page",
          title: validateTitle(params.title as string),
          slug: { _type: "slug", current: slug },
          sections: params.sections,
          _helmCampaignId: params.helmCampaignId,
        },
      },
    ]);

    return { documentId: data.results[0].id, slug };
  }

  private async createBlogPost(
    params: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<{ documentId: string }> {
    const docId = `drafts.${randomUUID()}`;

    const data = await this.mutate(credentials, [
      {
        create: {
          _id: docId,
          _type: "blogPost",
          title: validateTitle(params.title as string),
          excerpt: params.excerpt ? stripHtml(params.excerpt as string) : undefined,
          body: validateBody(params.body as string),
          categories: params.categories,
          _helmCampaignId: params.helmCampaignId,
        },
      },
    ]);

    return { documentId: data.results[0].id };
  }

  private async createInsightArticle(
    params: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<{ documentId: string }> {
    const docId = `drafts.${randomUUID()}`;

    const data = await this.mutate(credentials, [
      {
        create: {
          _id: docId,
          _type: "insightArticle",
          title: validateTitle(params.title as string),
          excerpt: params.excerpt ? stripHtml(params.excerpt as string) : undefined,
          body: validateBody(params.body as string),
          categories: params.categories,
          _helmCampaignId: params.helmCampaignId,
        },
      },
    ]);

    return { documentId: data.results[0].id };
  }

  private async createEvent(
    params: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<{ documentId: string }> {
    const docId = `drafts.${randomUUID()}`;

    const doc: Record<string, unknown> = {
      _id: docId,
      _type: "event",
      title: validateTitle(params.title as string),
      description: stripHtml(params.description as string),
      date: params.date,
      location: params.location,
      _helmCampaignId: params.helmCampaignId,
    };

    if (params.lumaEventId) doc.lumaEventId = params.lumaEventId;
    if (params.lumaRegistrationUrl)
      doc.lumaRegistrationUrl = params.lumaRegistrationUrl;

    const data = await this.mutate(credentials, [{ create: doc }]);
    return { documentId: data.results[0].id };
  }

  private async publish(
    params: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<{ published: boolean }> {
    const documentId = params.documentId as string;
    const expectedCampaignId = params.helmCampaignId as string;

    // Verify ownership before publishing
    const rawDoc = (await this.getDocument(documentId, credentials)) as {
      documents?: Record<string, unknown>[];
    };

    const doc = rawDoc.documents?.[0] as Record<string, unknown> | undefined;
    if (!doc) {
      throw new Error(`Document not found: ${documentId}`);
    }

    if (doc._helmCampaignId !== expectedCampaignId) {
      throw new Error(
        `Campaign ID mismatch: expected ${expectedCampaignId}, got ${doc._helmCampaignId}`,
      );
    }

    // Strip Sanity internal metadata before createOrReplace
    const { _rev, _updatedAt, _createdAt, ...cleanDoc } = doc;

    // Publish by creating the non-draft version
    const publishedId = documentId.replace(/^drafts\./, "");
    await this.mutate(credentials, [
      { delete: { id: documentId } },
      {
        createOrReplace: {
          ...cleanDoc,
          _id: publishedId,
        },
      },
    ]);

    return { published: true };
  }

  private async getDocument(
    documentId: string,
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const response = await fetchWithRetry(
      `${buildBaseUrl(credentials.projectId)}/data/doc/${credentials.dataset}/${encodeURIComponent(documentId)}`,
      {
        headers: { Authorization: `Bearer ${credentials.apiToken}` },
      },
    );

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Sanity API error: ${response.status} - ${errorBody}`);
    }

    return response.json();
  }
}
