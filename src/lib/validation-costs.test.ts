import { describe, it, expect } from "vitest";
import { CostQuerySchema, UpdateAgentThresholdsSchema } from "./validation";

describe("CostQuerySchema", () => {
  it("validates with defaults (no params)", () => {
    const result = CostQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.period).toBe("day");
    }
  });

  it("accepts valid period values", () => {
    for (const period of ["day", "week", "month"] as const) {
      const result = CostQuerySchema.safeParse({ period });
      expect(result.success).toBe(true);
    }
  });

  it("rejects invalid period", () => {
    const result = CostQuerySchema.safeParse({ period: "year" });
    expect(result.success).toBe(false);
  });

  it("accepts valid ISO date range", () => {
    const result = CostQuerySchema.safeParse({
      from: "2026-02-01T00:00:00.000Z",
      to: "2026-02-21T00:00:00.000Z",
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid date format", () => {
    const result = CostQuerySchema.safeParse({ from: "not-a-date" });
    expect(result.success).toBe(false);
  });

  it("accepts optional filter params", () => {
    const result = CostQuerySchema.safeParse({
      agentId: "agent_123",
      userId: "user_456",
      workflowTemplateId: "wf_789",
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty string for agentId", () => {
    const result = CostQuerySchema.safeParse({ agentId: "" });
    expect(result.success).toBe(false);
  });
});

describe("UpdateAgentThresholdsSchema", () => {
  it("validates valid threshold update", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costBudget: 25.0,
      costWarningThreshold: 50,
      costPauseThreshold: 90,
    });
    expect(result.success).toBe(true);
  });

  it("accepts partial updates", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costWarningThreshold: 60,
    });
    expect(result.success).toBe(true);
  });

  it("rejects warning threshold below 1", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costWarningThreshold: 0,
    });
    expect(result.success).toBe(false);
  });

  it("rejects pause threshold above 200", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costPauseThreshold: 201,
    });
    expect(result.success).toBe(false);
  });

  it("rejects negative budget", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({
      costBudget: -5,
    });
    expect(result.success).toBe(false);
  });

  it("accepts empty object (no changes)", () => {
    const result = UpdateAgentThresholdsSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});
