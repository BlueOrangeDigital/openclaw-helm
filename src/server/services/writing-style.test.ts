import { describe, it, expect, vi, beforeEach } from "vitest";
import { WritingStyleService } from "./writing-style";

const mockCreate = vi.fn();
vi.mock("@anthropic-ai/sdk", () => {
  return {
    default: class MockAnthropic {
      messages = { create: mockCreate };
    },
  };
});

describe("WritingStyleService", () => {
  let service: WritingStyleService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new WritingStyleService();
  });

  it("extracts writing style from samples", async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: "text", text: "Direct and professional tone. Uses short sentences." }],
      usage: { input_tokens: 100, output_tokens: 50 },
    });

    const result = await service.extractWritingStyle([
      "Hi team, quick update on the project.",
      "Let me know if you have questions.",
    ]);

    expect(result).toBe("Direct and professional tone. Uses short sentences.");
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining("analyzing writing samples"),
        messages: expect.arrayContaining([
          expect.objectContaining({ role: "user" }),
        ]),
      }),
    );
  });

  it("truncates output to 2000 characters", async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: "text", text: "a".repeat(3000) }],
      usage: { input_tokens: 100, output_tokens: 500 },
    });

    const result = await service.extractWritingStyle(["sample"]);
    expect(result.length).toBeLessThanOrEqual(2000);
  });

  it("handles empty response content", async () => {
    mockCreate.mockResolvedValue({
      content: [],
      usage: { input_tokens: 100, output_tokens: 0 },
    });

    const result = await service.extractWritingStyle(["sample"]);
    expect(result).toBe("");
  });

  it("throws on API error", async () => {
    mockCreate.mockRejectedValue(new Error("API error"));

    await expect(service.extractWritingStyle(["sample"])).rejects.toThrow("API error");
  });
});
