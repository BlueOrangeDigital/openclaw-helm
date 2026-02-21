import { describe, it, expect, vi, beforeEach } from "vitest";
import { AsanaAdapter } from "./adapter";

describe("AsanaAdapter", () => {
  let adapter: AsanaAdapter;

  beforeEach(() => {
    adapter = new AsanaAdapter();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("has correct name", () => {
    expect(adapter.name).toBe("asana");
  });

  describe("healthCheck", () => {
    it("returns true when API responds ok", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ data: { gid: "123" } })),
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
        new Response(JSON.stringify({ data: { gid: "123" } })),
      );
      await adapter.healthCheck({ accessToken: "test-token" });
    });

    it("routes createTask correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ data: { gid: "task-1", name: "New Task" } })),
      );
      const result = await adapter.callTool("createTask", {
        projectId: "proj-1",
        data: { name: "New Task" },
      });
      expect(result).toEqual({ data: { gid: "task-1", name: "New Task" } });
      expect(fetch).toHaveBeenLastCalledWith(
        "https://app.asana.com/api/1.0/tasks",
        expect.objectContaining({ method: "POST" }),
      );
    });

    it("routes updateTask correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ data: { gid: "task-1" } })),
      );
      const result = await adapter.callTool("updateTask", {
        taskId: "task-1",
        data: { completed: true },
      });
      expect(result).toEqual({ data: { gid: "task-1" } });
    });

    it("routes addComment correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ data: { gid: "story-1", text: "Done!" } })),
      );
      const result = await adapter.callTool("addComment", {
        taskId: "task-1",
        text: "Done!",
      });
      expect(result).toEqual({ data: { gid: "story-1", text: "Done!" } });
    });

    it("routes getProject correctly", async () => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(
          JSON.stringify({ data: { gid: "proj-1", name: "My Project" } }),
        ),
      );
      const result = await adapter.callTool("getProject", { projectId: "proj-1" });
      expect(result).toEqual({ data: { gid: "proj-1", name: "My Project" } });
    });

    it("throws for unknown method", async () => {
      await expect(adapter.callTool("unknown", {})).rejects.toThrow(
        "Unknown method: unknown",
      );
    });

    it("throws when API returns error status", async () => {
      vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 404 }));
      await expect(
        adapter.callTool("getProject", { projectId: "bad" }),
      ).rejects.toThrow("Asana API error: 404");
    });
  });

  describe("getAvailableTools", () => {
    it("returns four tool definitions", () => {
      const tools = adapter.getAvailableTools();
      expect(tools).toHaveLength(4);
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
      expect(names).toContain("createTask");
      expect(names).toContain("updateTask");
      expect(names).toContain("addComment");
      expect(names).toContain("getProject");
    });
  });
});
