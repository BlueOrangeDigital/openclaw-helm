import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DriveApiClientImpl } from "./drive-api-client";
import type { DriveApiClient, DriveFile } from "./drive-api-client";

describe("DriveApiClientImpl", () => {
  let client: DriveApiClient;
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    client = new DriveApiClientImpl();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("listFiles", () => {
    it("lists files in a folder with correct query params", async () => {
      const mockFiles: DriveFile[] = [
        {
          id: "file_1",
          name: "doc.txt",
          mimeType: "text/plain",
          modifiedTime: "2026-02-21T10:00:00Z",
          size: "1024",
        },
      ];

      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ files: mockFiles }),
      });

      const result = await client.listFiles("folder_1", "token_abc");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("'folder_1'+in+parents"),
        expect.objectContaining({
          headers: { Authorization: "Bearer token_abc" },
        }),
      );
      expect(result).toEqual(mockFiles);
    });

    it("throws on API error", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 403,
        statusText: "Forbidden",
      });

      await expect(client.listFiles("f1", "bad_token")).rejects.toThrow(
        "Drive API error: 403",
      );
    });

    it("returns empty array when no files", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ files: [] }),
      });

      const result = await client.listFiles("f1", "token");
      expect(result).toEqual([]);
    });
  });

  describe("exportFile", () => {
    it("exports a Google Doc as text/plain", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        text: () => Promise.resolve("Hello world"),
      });

      const result = await client.exportFile("file_1", "text/plain", "token");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/file_1/export?mimeType=text%2Fplain"),
        expect.objectContaining({
          headers: { Authorization: "Bearer token" },
        }),
      );
      expect(result).toBe("Hello world");
    });

    it("throws on export error", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
        statusText: "Not Found",
      });

      await expect(
        client.exportFile("f1", "text/plain", "token"),
      ).rejects.toThrow("Drive API error: 404");
    });
  });

  describe("downloadFile", () => {
    it("downloads a file as text", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        text: () => Promise.resolve("file content here"),
      });

      const result = await client.downloadFile("file_1", "token");

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/file_1?alt=media"),
        expect.objectContaining({
          headers: { Authorization: "Bearer token" },
        }),
      );
      expect(result).toBe("file content here");
    });

    it("throws on download error", async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
      });

      await expect(client.downloadFile("f1", "token")).rejects.toThrow(
        "Drive API error: 500",
      );
    });
  });
});
