import { describe, it, expect } from "vitest";
import {
  CreatePersonaSchema,
  CreateAgentSchema,
  UpdateAgentStateSchema,
  CreateApprovalSchema,
  AgentState,
  ApprovalType,
} from "./validation";

describe("CreatePersonaSchema", () => {
  it("validates a valid persona", () => {
    const result = CreatePersonaSchema.safeParse({
      name: "Scout",
      ownerUserId: "user_123",
      personalityConfig: { tone: "professional" },
    });
    expect(result.success).toBe(true);
  });

  it("rejects empty name", () => {
    const result = CreatePersonaSchema.safeParse({
      name: "",
      ownerUserId: "user_123",
    });
    expect(result.success).toBe(false);
  });
});

describe("CreateAgentSchema", () => {
  it("validates a valid agent creation", () => {
    const result = CreateAgentSchema.safeParse({
      personaId: "persona_123",
      workflowTemplateId: "wf_123",
      workflowVersion: 1,
      pollingIntervalMin: 30,
      costBudget: 10.0,
    });
    expect(result.success).toBe(true);
  });

  it("rejects polling interval below 5 minutes", () => {
    const result = CreateAgentSchema.safeParse({
      personaId: "persona_123",
      workflowTemplateId: "wf_123",
      workflowVersion: 1,
      pollingIntervalMin: 2,
    });
    expect(result.success).toBe(false);
  });
});

describe("UpdateAgentStateSchema", () => {
  it("validates valid state transitions", () => {
    const result = UpdateAgentStateSchema.safeParse({
      state: AgentState.RUNNING,
    });
    expect(result.success).toBe(true);
  });

  it("rejects invalid state", () => {
    const result = UpdateAgentStateSchema.safeParse({
      state: "INVALID",
    });
    expect(result.success).toBe(false);
  });
});

describe("CreateApprovalSchema", () => {
  it("validates a binary approval request", () => {
    const result = CreateApprovalSchema.safeParse({
      agentInstanceId: "agent_123",
      stageName: "campaign_strategy",
      approvalType: ApprovalType.BINARY,
      payload: { message: "Approve this campaign?" },
      approverUserId: "user_1",
    });
    expect(result.success).toBe(true);
  });

  it("requires an approver", () => {
    const result = CreateApprovalSchema.safeParse({
      agentInstanceId: "agent_123",
      stageName: "campaign_strategy",
      approvalType: ApprovalType.BINARY,
      payload: {},
      approverUserId: "",
    });
    expect(result.success).toBe(false);
  });
});
