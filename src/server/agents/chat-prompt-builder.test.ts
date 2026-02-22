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

  it("includes workflow-vs-independent task instructions when stage definition present", () => {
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
    expect(prompt).toContain("ask the user");
    expect(prompt).toContain("workflow stage");
    expect(prompt).toContain("independent");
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
});
