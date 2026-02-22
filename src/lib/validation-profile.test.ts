import { describe, it, expect } from "vitest";
import {
  CreateProfileSchema,
  UpdateProfileSchema,
  WritingStyleRequestSchema,
  INDUSTRY_OPTIONS,
  TONE_OPTIONS,
  FORMALITY_OPTIONS,
} from "./validation";

describe("CreateProfileSchema", () => {
  it("validates a complete profile", () => {
    const result = CreateProfileSchema.safeParse({
      title: "CEO",
      company: "Blue Orange Digital",
      companyDescription: "AI consulting firm",
      industry: "Technology",
      tone: "professional",
      formalityLevel: "semi-formal",
      preferredSignOff: "Best, Josh",
    });
    expect(result.success).toBe(true);
  });

  it("validates with all fields empty (all optional)", () => {
    const result = CreateProfileSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it("rejects title exceeding 100 characters", () => {
    const result = CreateProfileSchema.safeParse({
      title: "a".repeat(101),
    });
    expect(result.success).toBe(false);
  });

  it("rejects company exceeding 200 characters", () => {
    const result = CreateProfileSchema.safeParse({
      company: "a".repeat(201),
    });
    expect(result.success).toBe(false);
  });

  it("rejects companyDescription exceeding 2000 characters", () => {
    const result = CreateProfileSchema.safeParse({
      companyDescription: "a".repeat(2001),
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid industry", () => {
    const result = CreateProfileSchema.safeParse({
      industry: "Invalid Industry",
    });
    expect(result.success).toBe(false);
  });

  it("accepts all valid industry options", () => {
    for (const industry of INDUSTRY_OPTIONS) {
      const result = CreateProfileSchema.safeParse({ industry });
      expect(result.success).toBe(true);
    }
  });

  it("rejects invalid tone", () => {
    const result = CreateProfileSchema.safeParse({ tone: "aggressive" });
    expect(result.success).toBe(false);
  });

  it("rejects invalid formalityLevel", () => {
    const result = CreateProfileSchema.safeParse({
      formalityLevel: "ultra-formal",
    });
    expect(result.success).toBe(false);
  });

  it("rejects preferredSignOff exceeding 200 characters", () => {
    const result = CreateProfileSchema.safeParse({
      preferredSignOff: "a".repeat(201),
    });
    expect(result.success).toBe(false);
  });
});

describe("UpdateProfileSchema", () => {
  it("allows partial updates", () => {
    const result = UpdateProfileSchema.safeParse({ title: "CTO" });
    expect(result.success).toBe(true);
  });
});

describe("WritingStyleRequestSchema", () => {
  it("validates valid samples", () => {
    const result = WritingStyleRequestSchema.safeParse({
      samples: ["Hello, I wanted to follow up on our conversation."],
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty samples array", () => {
    const result = WritingStyleRequestSchema.safeParse({ samples: [] });
    expect(result.success).toBe(false);
  });

  it("rejects more than 5 samples", () => {
    const result = WritingStyleRequestSchema.safeParse({
      samples: Array(6).fill("sample text"),
    });
    expect(result.success).toBe(false);
  });

  it("rejects a sample exceeding 3000 characters", () => {
    const result = WritingStyleRequestSchema.safeParse({
      samples: ["a".repeat(3001)],
    });
    expect(result.success).toBe(false);
  });
});
