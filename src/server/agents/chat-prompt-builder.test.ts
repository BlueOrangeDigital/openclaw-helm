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
});
