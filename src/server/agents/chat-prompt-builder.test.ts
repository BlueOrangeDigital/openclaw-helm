import { describe, it, expect } from "vitest";
import { buildChatSystemPrompt } from "./chat-prompt-builder";

describe("buildChatSystemPrompt", () => {
  it("includes persona name and description", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Sales Agent",
      personalityConfig: { description: "A friendly sales rep" },
      workflowName: "ABM Campaign",
      currentStage: "campaign_strategy",
      connectedIntegrations: ["slack", "asana"],
    });
    expect(prompt).toContain("Sales Agent");
    expect(prompt).toContain("A friendly sales rep");
  });

  it("includes workflow context with current stage", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "ABM Campaign",
      currentStage: "icp_research",
      connectedIntegrations: [],
    });
    expect(prompt).toContain("ABM Campaign");
    expect(prompt).toContain("icp_research");
  });

  it("handles null current stage", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "Workflow",
      currentStage: null,
      connectedIntegrations: [],
    });
    expect(prompt).toContain("Workflow");
    expect(prompt).not.toContain("null");
  });

  it("lists connected integrations", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "Workflow",
      currentStage: null,
      connectedIntegrations: ["slack", "asana"],
    });
    expect(prompt).toContain("slack");
    expect(prompt).toContain("asana");
  });

  it("handles no connected integrations", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "Workflow",
      currentStage: null,
      connectedIntegrations: [],
    });
    expect(prompt).toContain("No integrations");
  });

  it("handles empty personalityConfig", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "Workflow",
      currentStage: null,
      connectedIntegrations: [],
    });
    expect(prompt).toContain("You are Agent");
  });

  it("includes stage definition details when provided", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "ABM Campaign",
      currentStage: "icp_research",
      connectedIntegrations: [],
      stageDefinition: {
        name: "icp_research",
        description: "Research ideal customer profiles",
        tools: ["slack.postMessage", "asana.createTask"],
        successCriteria: "ICP document created",
      },
    });
    expect(prompt).toContain("Research ideal customer profiles");
    expect(prompt).toContain("slack.postMessage");
    expect(prompt).toContain("asana.createTask");
    expect(prompt).toContain("ICP document created");
    expect(prompt).toContain("start_workflow_stage");
  });

  it("includes prompt template when provided in stage definition", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "Workflow",
      currentStage: "stage1",
      connectedIntegrations: [],
      stageDefinition: {
        name: "stage1",
        description: "Do stuff",
        tools: [],
        promptTemplate: "Follow these specific instructions for the stage.",
      },
    });
    expect(prompt).toContain("Follow these specific instructions for the stage.");
  });

  it("includes greeting instructions when stage definition present", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "Workflow",
      currentStage: "stage1",
      connectedIntegrations: [],
      stageDefinition: {
        name: "stage1",
        description: "Do stuff",
        tools: [],
      },
    });
    expect(prompt).toContain("Greet the user by name");
    expect(prompt).toContain("ask what they'd like to work on");
    expect(prompt).toContain("start_workflow_stage");
  });

  it("includes prior stage outputs when provided", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: {},
      workflowName: "Workflow",
      currentStage: "stage2",
      connectedIntegrations: [],
      stageDefinition: {
        name: "stage2",
        description: "Build on prior work",
        tools: [],
      },
      priorStageOutputs: {
        stage1: "Completed ICP research with 3 profiles identified.",
      },
    });
    expect(prompt).toContain("stage1");
    expect(prompt).toContain("Completed ICP research with 3 profiles identified.");
  });

  it("works without stageDefinition (backward compatibility)", () => {
    const prompt = buildChatSystemPrompt({
      personaName: "Agent",
      personalityConfig: { description: "Helpful agent" },
      workflowName: "Workflow",
      currentStage: "stage1",
      connectedIntegrations: ["slack"],
    });
    expect(prompt).toContain("You are Agent");
    expect(prompt).toContain("Helpful agent");
    expect(prompt).toContain("Workflow");
    expect(prompt).toContain("slack");
    expect(prompt).not.toContain("start_workflow_stage");
  });

  describe("user identity injection", () => {
    it("includes user identity block when userProfile is provided", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: null,
        connectedIntegrations: [],
        userProfile: {
          name: "Josh",
          title: "CEO",
          company: "Blue Orange Digital",
          companyDescription: "AI consulting firm",
          tone: "professional",
          formalityLevel: "semi-formal",
          preferredSignOff: "Best, Josh",
          writingStyleSummary: "Direct and concise",
        },
      });
      expect(result).toContain("<user-identity>");
      expect(result).toContain("Josh");
      expect(result).toContain("CEO");
      expect(result).toContain("Blue Orange Digital");
      expect(result).toContain("Direct and concise");
      expect(result).toContain("</user-identity>");
    });

    it("omits user identity block when userProfile is null", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: null,
        connectedIntegrations: [],
        userProfile: null,
      });
      expect(result).not.toContain("<user-identity>");
    });

    it("omits user identity block when userProfile is undefined", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: null,
        connectedIntegrations: [],
      });
      expect(result).not.toContain("<user-identity>");
    });

    it("omits null fields from user identity block", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: null,
        connectedIntegrations: [],
        userProfile: {
          name: "Josh",
          title: "CEO",
        },
      });
      expect(result).toContain("Josh");
      expect(result).toContain("CEO");
      expect(result).not.toContain("undefined");
      expect(result).not.toContain("null");
    });
  });

  describe("campaign awareness injection", () => {
    it("includes active campaigns block when campaigns are provided", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: "icp_research",
        connectedIntegrations: [],
        activeCampaigns: [
          {
            agentId: "a1",
            agentName: "Hunter",
            workflowName: "ABM BDR",
            currentStage: "asset_creation",
            stageNumber: 3,
            totalStages: 8,
            state: "RUNNING",
            pendingApprovals: 0,
            lastActivityAt: new Date(),
          },
        ],
      });
      expect(result).toContain("<active-campaigns>");
      expect(result).toContain("Hunter");
      expect(result).toContain("Stage 3 of 8");
      expect(result).toContain("</active-campaigns>");
    });

    it("omits campaign block when activeCampaigns is empty", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: null,
        connectedIntegrations: [],
        activeCampaigns: [],
      });
      expect(result).not.toContain("<active-campaigns>");
    });

    it("omits campaign block when activeCampaigns is undefined", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: null,
        connectedIntegrations: [],
      });
      expect(result).not.toContain("<active-campaigns>");
    });
  });

  describe("unified greeting instructions", () => {
    it("includes first-message greeting with campaigns when stageDefinition and campaigns are present", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: "icp_research",
        connectedIntegrations: [],
        isFirstMessage: true,
        stageDefinition: {
          name: "icp_research",
          description: "Research",
          tools: [],
        },
        activeCampaigns: [
          {
            agentId: "a1",
            agentName: "Other",
            workflowName: "ABM",
            currentStage: "s1",
            stageNumber: 1,
            totalStages: 3,
            state: "RUNNING",
            pendingApprovals: 0,
            lastActivityAt: new Date(),
          },
        ],
      });
      expect(result).toContain("Greet the user by name");
      expect(result).toContain("check on other campaigns");
    });

    it("uses simple greeting when no active campaigns", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: "icp_research",
        connectedIntegrations: [],
        isFirstMessage: true,
        stageDefinition: {
          name: "icp_research",
          description: "Research",
          tools: [],
        },
        activeCampaigns: [],
      });
      expect(result).toContain("ask what they'd like to work on");
      expect(result).not.toContain("check on other campaigns");
    });

    it("uses continuation instructions when not the first message", () => {
      const result = buildChatSystemPrompt({
        personaName: "Scout",
        personalityConfig: {},
        workflowName: "ABM BDR",
        currentStage: "icp_research",
        connectedIntegrations: [],
        isFirstMessage: false,
        stageDefinition: {
          name: "icp_research",
          description: "Research",
          tools: [],
        },
        activeCampaigns: [
          {
            agentId: "a1",
            agentName: "Other",
            workflowName: "ABM",
            currentStage: "s1",
            stageNumber: 1,
            totalStages: 3,
            state: "RUNNING",
            pendingApprovals: 0,
            lastActivityAt: new Date(),
          },
        ],
      });
      expect(result).toContain("Continue the conversation naturally");
      expect(result).not.toContain("Greet the user by name");
    });
  });
});
