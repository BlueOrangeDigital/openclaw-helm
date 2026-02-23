import { describe, it, expect, vi, beforeEach } from "vitest";
import { SanityAdapter } from "./adapter";

describe("SanityAdapter", () => {
  let adapter: SanityAdapter;
  const creds = {
    projectId: "proj-1",
    dataset: "production",
    apiToken: "sk-test-token",
  };

  beforeEach(() => {
    adapter = new SanityAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("sanity");
  });

  describe("healthCheck", () => {
    it("returns true when API responds ok", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 200 }));
      const result = await adapter.healthCheck(creds);
      expect(result).toBe(true);
      expect(fetch).toHaveBeenCalledWith(
        "https://proj-1.api.sanity.io/v2024-01-01/projects/proj-1",
        {
          headers: { Authorization: "Bearer sk-test-token" },
        },
      );
    });

    it("returns false on error", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));
      expect(await adapter.healthCheck(creds)).toBe(false);
    });

    it("returns false when fetch throws", async () => {
      vi.mocked(fetch).mockRejectedValue(new Error("Network"));
      expect(await adapter.healthCheck(creds)).toBe(false);
    });
  });

  describe("callTool", () => {
    describe("createPage", () => {
      it("creates a draft page document with sections and helmCampaignId", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response(
            JSON.stringify({
              results: [{ id: "drafts.page-abc", operation: "create" }],
            }),
          ),
        );

        const result = await adapter.callTool(
          "createPage",
          {
            title: "AI Consulting Landing Page",
            slug: "ai-consulting",
            sections: [
              { sectionType: "heroSection", content: { heading: "Welcome" } },
            ],
            helmCampaignId: "campaign-1",
          },
          creds,
        );

        expect(result).toEqual(
          expect.objectContaining({
            documentId: expect.any(String),
            slug: "ai-consulting",
          }),
        );

        const body = JSON.parse(
          (vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string,
        );
        const doc = body.mutations[0].create;
        expect(doc._type).toBe("page");
        expect(doc._id).toMatch(/^drafts\./);
        expect(doc._helmCampaignId).toBe("campaign-1");
        expect(doc.slug.current).toBe("ai-consulting");
      });

      it("strips HTML from text content in sections", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response(
            JSON.stringify({
              results: [{ id: "drafts.page-1", operation: "create" }],
            }),
          ),
        );

        await adapter.callTool(
          "createPage",
          {
            title: "<script>alert('xss')</script>My Page",
            slug: "test",
            sections: [],
            helmCampaignId: "c-1",
          },
          creds,
        );

        const body = JSON.parse(
          (vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string,
        );
        expect(body.mutations[0].create.title).toBe("alert('xss')My Page");
      });
    });

    describe("createBlogPost", () => {
      it("creates a draft blog post", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response(
            JSON.stringify({
              results: [{ id: "drafts.blog-1", operation: "create" }],
            }),
          ),
        );

        const result = await adapter.callTool(
          "createBlogPost",
          {
            title: "Why AI Matters",
            excerpt: "A brief overview",
            body: "AI is transforming business...",
            categories: ["AI", "Consulting"],
            helmCampaignId: "campaign-1",
          },
          creds,
        );

        expect(result).toEqual(
          expect.objectContaining({ documentId: expect.any(String) }),
        );

        const body = JSON.parse(
          (vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string,
        );
        expect(body.mutations[0].create._type).toBe("blogPost");
      });

      it("rejects title exceeding max length", async () => {
        const longTitle = "x".repeat(201);
        await expect(
          adapter.callTool(
            "createBlogPost",
            { title: longTitle, body: "test", helmCampaignId: "c-1" },
            creds,
          ),
        ).rejects.toThrow("exceeds maximum length");
      });

      it("rejects empty body content", async () => {
        await expect(
          adapter.callTool(
            "createBlogPost",
            { title: "Valid Title", body: "   ", helmCampaignId: "c-1" },
            creds,
          ),
        ).rejects.toThrow("Body must contain non-empty text content");
      });
    });

    describe("createInsightArticle", () => {
      it("creates a draft insight article", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response(
            JSON.stringify({
              results: [{ id: "drafts.insight-1", operation: "create" }],
            }),
          ),
        );

        const result = await adapter.callTool(
          "createInsightArticle",
          {
            title: "Data Engineering Trends",
            excerpt: "Key trends in 2026",
            body: "The data engineering landscape...",
            categories: ["Data", "Engineering"],
            helmCampaignId: "campaign-1",
          },
          creds,
        );

        expect(result).toEqual(
          expect.objectContaining({ documentId: expect.any(String) }),
        );

        const body = JSON.parse(
          (vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string,
        );
        expect(body.mutations[0].create._type).toBe("insightArticle");
        expect(body.mutations[0].create._helmCampaignId).toBe("campaign-1");
      });
    });

    describe("createEvent", () => {
      it("creates a draft event document with Luma ID", async () => {
        vi.mocked(fetch).mockResolvedValue(
          new Response(
            JSON.stringify({
              results: [{ id: "drafts.event-1", operation: "create" }],
            }),
          ),
        );

        const result = await adapter.callTool(
          "createEvent",
          {
            title: "AI Workshop NYC",
            description: "Hands-on AI workshop",
            date: "2026-03-15",
            location: "New York",
            lumaEventId: "evt-123",
            lumaRegistrationUrl: "https://lu.ma/abc",
            helmCampaignId: "campaign-1",
          },
          creds,
        );

        expect(result).toEqual(
          expect.objectContaining({ documentId: expect.any(String) }),
        );

        const body = JSON.parse(
          (vi.mocked(fetch).mock.calls[0][1] as RequestInit).body as string,
        );
        const doc = body.mutations[0].create;
        expect(doc._type).toBe("event");
        expect(doc.lumaEventId).toBe("evt-123");
      });
    });

    describe("publish", () => {
      it("fetches draft, verifies helmCampaignId, then publishes", async () => {
        // First call: getDocument to verify ownership (Sanity doc API returns envelope)
        vi.mocked(fetch)
          .mockResolvedValueOnce(
            new Response(
              JSON.stringify({
                documents: [{
                  _id: "drafts.page-1",
                  _type: "page",
                  _helmCampaignId: "campaign-1",
                  _rev: "abc123",
                  _updatedAt: "2026-01-01T00:00:00Z",
                  _createdAt: "2026-01-01T00:00:00Z",
                  title: "Test Page",
                }],
              }),
            ),
          )
          // Second call: publish mutation
          .mockResolvedValueOnce(
            new Response(
              JSON.stringify({
                results: [{ id: "page-1", operation: "create" }],
              }),
            ),
          );

        await adapter.callTool(
          "publish",
          { documentId: "drafts.page-1", helmCampaignId: "campaign-1" },
          creds,
        );

        // Verify it checked ownership first, then published
        expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);

        // Verify the publish mutation strips internal metadata
        const publishBody = JSON.parse(
          (vi.mocked(fetch).mock.calls[1][1] as RequestInit).body as string,
        );
        const createOrReplace = publishBody.mutations[1].createOrReplace;
        expect(createOrReplace._id).toBe("page-1");
        expect(createOrReplace._rev).toBeUndefined();
        expect(createOrReplace._updatedAt).toBeUndefined();
        expect(createOrReplace._createdAt).toBeUndefined();
        expect(createOrReplace.title).toBe("Test Page");
      });

      it("rejects publish when helmCampaignId does not match", async () => {
        vi.mocked(fetch).mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              documents: [{
                _id: "drafts.page-1",
                _helmCampaignId: "other-campaign",
              }],
            }),
          ),
        );

        await expect(
          adapter.callTool(
            "publish",
            { documentId: "drafts.page-1", helmCampaignId: "campaign-1" },
            creds,
          ),
        ).rejects.toThrow("Campaign ID mismatch");
      });
    });

    describe("getDocument", () => {
      it("fetches document by ID", async () => {
        const doc = { _id: "page-1", _type: "page", title: "Test" };
        vi.mocked(fetch).mockResolvedValue(
          new Response(JSON.stringify(doc)),
        );

        const result = await adapter.callTool(
          "getDocument",
          { documentId: "page-1" },
          creds,
        );

        expect(result).toEqual(doc);
        expect(fetch).toHaveBeenCalledWith(
          expect.stringContaining("page-1"),
          expect.any(Object),
        );
      });
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown",
      );
    });
  });

  describe("getAvailableTools", () => {
    it("returns six tool definitions", () => {
      expect(adapter.getAvailableTools()).toHaveLength(6);
    });

    it("includes all expected methods", () => {
      const names = adapter.getAvailableTools().map((t) => t.name);
      expect(names).toEqual(
        expect.arrayContaining([
          "createPage",
          "createBlogPost",
          "createInsightArticle",
          "createEvent",
          "publish",
          "getDocument",
        ]),
      );
    });
  });
});
