import { describe, it, expect, vi, beforeEach } from "vitest";
import { GoogleWorkspaceAdapter } from "./adapter";

describe("GoogleWorkspaceAdapter", () => {
  let adapter: GoogleWorkspaceAdapter;

  beforeEach(() => {
    adapter = new GoogleWorkspaceAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("google-workspace");
  });

  describe("healthCheck", () => {
    it("returns true when API responds ok", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ user: { displayName: "Test" } })),
      );
      const result = await adapter.healthCheck({ accessToken: "test-token" });
      expect(result).toBe(true);
    });

    it("returns false when API responds with error", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 401 }));
      const result = await adapter.healthCheck({ accessToken: "bad-token" });
      expect(result).toBe(false);
    });

    it("returns false when fetch throws", async () => {
      vi.mocked(fetch).mockRejectedValue(new Error("Network error"));
      const result = await adapter.healthCheck({ accessToken: "token" });
      expect(result).toBe(false);
    });
  });

  describe("callTool", () => {
    beforeEach(async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ user: {} })),
      );
      await adapter.healthCheck({ accessToken: "test-token" });
    });

    it("routes createDoc correctly", async () => {
      vi.mocked(fetch)
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ documentId: "doc-1", title: "Test" })),
        )
        .mockResolvedValueOnce(new Response(JSON.stringify({ replies: [] })));
      const result = await adapter.callTool("createDoc", {
        title: "Test Doc",
        content: "Hello world",
      });
      expect(result).toEqual({ documentId: "doc-1", title: "Test" });
    });

    it("routes updateDoc correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ replies: [] })),
      );
      const result = await adapter.callTool("updateDoc", {
        docId: "doc-1",
        content: "Updated content",
      });
      expect(result).toEqual({ replies: [] });
    });

    it("routes shareDoc correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ id: "perm-1" })),
      );
      const result = await adapter.callTool("shareDoc", {
        docId: "doc-1",
        email: "user@example.com",
      });
      expect(result).toEqual({ id: "perm-1" });
    });

    it("routes createSheet correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ spreadsheetId: "sheet-1" })),
      );
      const result = await adapter.callTool("createSheet", {
        title: "Test Sheet",
        data: [["A", "B"], ["1", "2"]],
      });
      expect(result).toEqual({ spreadsheetId: "sheet-1" });
    });

    it("routes updateSheet correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ updatedCells: 4 })),
      );
      const result = await adapter.callTool("updateSheet", {
        sheetId: "sheet-1",
        range: "A1:B2",
        data: [["X", "Y"]],
      });
      expect(result).toEqual({ updatedCells: 4 });
    });

    it("routes uploadToDrive correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ id: "file-1" })),
      );
      const result = await adapter.callTool("uploadToDrive", {
        folderId: "folder-1",
        file: { name: "test.txt", mimeType: "text/plain", content: "hello" },
      });
      expect(result).toEqual({ id: "file-1" });
    });

    it("routes listDriveFolder correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ files: [{ id: "f1", name: "doc.txt" }] })),
      );
      const result = await adapter.callTool("listDriveFolder", {
        folderId: "folder-1",
      });
      expect(result).toEqual({ files: [{ id: "f1", name: "doc.txt" }] });
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown",
      );
    });

    it("throws when API returns error status", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));
      await expect(
        adapter.callTool("listDriveFolder", { folderId: "f1" }),
      ).rejects.toThrow("Google API error: 403");
    });
  });

  describe("getAvailableTools", () => {
    it("returns seven tool definitions", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(7);
    });

    it("each tool has required fields", () => {
      const tools = adapter.getAvailableTools();
      for (const tool of tools) {
        expect(tool).toHaveProperty("name");
        expect(tool).toHaveProperty("description");
        expect(tool).toHaveProperty("inputSchema");
      }
    });

    it("includes all expected methods", () => {
      const tools = adapter.getAvailableTools();
      const names = tools.map((t) => t.name);
      expect(names).toContain("createDoc");
      expect(names).toContain("updateDoc");
      expect(names).toContain("shareDoc");
      expect(names).toContain("createSheet");
      expect(names).toContain("updateSheet");
      expect(names).toContain("uploadToDrive");
      expect(names).toContain("listDriveFolder");
    });
  });
});
