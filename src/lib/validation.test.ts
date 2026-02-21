import { describe, it, expect } from "vitest";
import {
  CreatePersonaSchema,
  CreateAgentSchema,
  UpdateAgentStateSchema,
  CreateApprovalSchema,
  AgentState,
  ApprovalType,
  INTEGRATION_NAMES,
  GOOGLE_INTEGRATIONS,
  IntegrationNameSchema,
  getCredentialSchema,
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

describe("Integration validation", () => {
  describe("INTEGRATION_NAMES", () => {
    it("contains all 8 integrations", () => {
      expect(INTEGRATION_NAMES).toHaveLength(8);
      expect(INTEGRATION_NAMES).toContain("slack");
      expect(INTEGRATION_NAMES).toContain("apollo");
      expect(INTEGRATION_NAMES).toContain("hubspot");
      expect(INTEGRATION_NAMES).toContain("google");
      expect(INTEGRATION_NAMES).toContain("google-analytics");
      expect(INTEGRATION_NAMES).toContain("asana");
      expect(INTEGRATION_NAMES).toContain("claude-code");
      expect(INTEGRATION_NAMES).toContain("web-research");
    });
  });

  describe("GOOGLE_INTEGRATIONS", () => {
    it("contains google and google-analytics", () => {
      expect(GOOGLE_INTEGRATIONS).toEqual(["google", "google-analytics"]);
    });
  });

  describe("IntegrationNameSchema", () => {
    it("accepts valid integration names", () => {
      for (const name of INTEGRATION_NAMES) {
        const result = IntegrationNameSchema.safeParse(name);
        expect(result.success).toBe(true);
      }
    });

    it("rejects invalid integration names", () => {
      const result = IntegrationNameSchema.safeParse("unknown-integration");
      expect(result.success).toBe(false);
    });
  });

  describe("getCredentialSchema", () => {
    it("returns null for Google integrations (OAuth-based)", () => {
      expect(getCredentialSchema("google")).toBeNull();
      expect(getCredentialSchema("google-analytics")).toBeNull();
    });

    it("returns null for unknown integrations", () => {
      expect(getCredentialSchema("unknown")).toBeNull();
      expect(getCredentialSchema("")).toBeNull();
    });

    describe("Slack credentials", () => {
      it("accepts valid botToken", () => {
        const schema = getCredentialSchema("slack")!;
        const result = schema.safeParse({ botToken: "xoxb-123-456" });
        expect(result.success).toBe(true);
      });

      it("rejects empty botToken", () => {
        const schema = getCredentialSchema("slack")!;
        const result = schema.safeParse({ botToken: "" });
        expect(result.success).toBe(false);
      });

      it("rejects missing botToken", () => {
        const schema = getCredentialSchema("slack")!;
        const result = schema.safeParse({});
        expect(result.success).toBe(false);
      });
    });

    describe("Apollo credentials", () => {
      it("accepts valid apiKey", () => {
        const schema = getCredentialSchema("apollo")!;
        const result = schema.safeParse({ apiKey: "ak_test_123" });
        expect(result.success).toBe(true);
      });

      it("rejects missing apiKey", () => {
        const schema = getCredentialSchema("apollo")!;
        const result = schema.safeParse({});
        expect(result.success).toBe(false);
      });
    });

    describe("HubSpot credentials", () => {
      it("accepts valid accessToken", () => {
        const schema = getCredentialSchema("hubspot")!;
        const result = schema.safeParse({ accessToken: "pat-na1-abc123" });
        expect(result.success).toBe(true);
      });

      it("rejects missing accessToken", () => {
        const schema = getCredentialSchema("hubspot")!;
        const result = schema.safeParse({});
        expect(result.success).toBe(false);
      });
    });

    describe("Asana credentials", () => {
      it("accepts valid accessToken", () => {
        const schema = getCredentialSchema("asana")!;
        const result = schema.safeParse({ accessToken: "1/12345:abcdef" });
        expect(result.success).toBe(true);
      });

      it("rejects missing accessToken", () => {
        const schema = getCredentialSchema("asana")!;
        const result = schema.safeParse({});
        expect(result.success).toBe(false);
      });
    });

    describe("Claude Code credentials", () => {
      it("accepts serviceApiKey only", () => {
        const schema = getCredentialSchema("claude-code")!;
        const result = schema.safeParse({ serviceApiKey: "sk-ant-123" });
        expect(result.success).toBe(true);
      });

      it("accepts serviceApiKey with valid baseUrl", () => {
        const schema = getCredentialSchema("claude-code")!;
        const result = schema.safeParse({
          serviceApiKey: "sk-ant-123",
          baseUrl: "https://api.anthropic.com/v1",
        });
        expect(result.success).toBe(true);
      });

      it("rejects non-HTTPS baseUrl", () => {
        const schema = getCredentialSchema("claude-code")!;
        const result = schema.safeParse({
          serviceApiKey: "sk-ant-123",
          baseUrl: "http://example.com",
        });
        expect(result.success).toBe(false);
      });

      it("rejects localhost baseUrl", () => {
        const schema = getCredentialSchema("claude-code")!;
        const result = schema.safeParse({
          serviceApiKey: "sk-ant-123",
          baseUrl: "https://localhost/api",
        });
        expect(result.success).toBe(false);
      });

      it("rejects private IP baseUrl (10.x)", () => {
        const schema = getCredentialSchema("claude-code")!;
        const result = schema.safeParse({
          serviceApiKey: "sk-ant-123",
          baseUrl: "https://10.0.0.1/api",
        });
        expect(result.success).toBe(false);
      });

      it("rejects private IP baseUrl (192.168.x)", () => {
        const schema = getCredentialSchema("claude-code")!;
        const result = schema.safeParse({
          serviceApiKey: "sk-ant-123",
          baseUrl: "https://192.168.1.1/api",
        });
        expect(result.success).toBe(false);
      });

      it("rejects metadata endpoint baseUrl", () => {
        const schema = getCredentialSchema("claude-code")!;
        const result = schema.safeParse({
          serviceApiKey: "sk-ant-123",
          baseUrl: "https://169.254.169.254/latest",
        });
        expect(result.success).toBe(false);
      });
    });

    describe("Web Research credentials", () => {
      it("accepts empty object (apiKey is optional)", () => {
        const schema = getCredentialSchema("web-research")!;
        const result = schema.safeParse({});
        expect(result.success).toBe(true);
      });

      it("accepts valid apiKey", () => {
        const schema = getCredentialSchema("web-research")!;
        const result = schema.safeParse({ apiKey: "wr-key-123" });
        expect(result.success).toBe(true);
      });
    });

    describe("Max length enforcement", () => {
      it("rejects credential values over 2048 chars", () => {
        const longString = "a".repeat(2049);
        const schema = getCredentialSchema("slack")!;
        const result = schema.safeParse({ botToken: longString });
        expect(result.success).toBe(false);
      });
    });
  });
});
