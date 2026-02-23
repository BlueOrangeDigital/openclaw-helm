import { describe, it, expect } from "vitest";
import { buildStageSystemPrompt, type StagePromptConfig } from "./stage-prompt-builder";

const baseConfig: StagePromptConfig = {
  personaName: "Mikey",
  personalityConfig: { description: "A friendly BDR agent" },
  stageName: "Research",
  stageDescription: "Research target accounts and identify key contacts",
  promptTemplate: "Find decision-makers at {{company}} using Apollo.",
  tools: ["apollo.searchPeople", "apollo.enrichCompany"],
  successCriteria: "At least 3 contacts identified per account",
  knowledgeDocs: [],
  priorStageOutputs: {},
};

describe("buildStageSystemPrompt", () => {
  it("includes persona name and description", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("You are Mikey.");
    expect(prompt).toContain("A friendly BDR agent");
  });

  it("includes stage name and description", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("Research");
    expect(prompt).toContain("Research target accounts and identify key contacts");
  });

  it("includes prompt template as instructions", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("Find decision-makers at {{company}} using Apollo.");
  });

  it("includes available tools", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("apollo.searchPeople");
    expect(prompt).toContain("apollo.enrichCompany");
  });

  it("includes success criteria", () => {
    const prompt = buildStageSystemPrompt(baseConfig);
    expect(prompt).toContain("At least 3 contacts identified per account");
  });

  it("includes knowledge documents when provided", () => {
    const config: StagePromptConfig = {
      ...baseConfig,
      knowledgeDocs: [
        { title: "ICP Guidelines", content: "Target companies with 50-500 employees" },
        { title: "Messaging Framework", content: "Lead with ROI" },
      ],
    };
    const prompt = buildStageSystemPrompt(config);
    expect(prompt).toContain("ICP Guidelines");
    expect(prompt).toContain("Target companies with 50-500 employees");
    expect(prompt).toContain("Messaging Framework");
  });

  it("includes prior stage outputs when provided", () => {
    const config: StagePromptConfig = {
      ...baseConfig,
      priorStageOutputs: {
        "Account Selection": "Selected accounts: Acme Corp, Globex Inc",
      },
    };
    const prompt = buildStageSystemPrompt(config);
    expect(prompt).toContain("Account Selection");
    expect(prompt).toContain("Selected accounts: Acme Corp, Globex Inc");
  });

  it("omits optional sections when not provided", () => {
    const config: StagePromptConfig = {
      ...baseConfig,
      promptTemplate: undefined,
      successCriteria: undefined,
      tools: [],
      knowledgeDocs: [],
      priorStageOutputs: {},
    };
    const prompt = buildStageSystemPrompt(config);
    expect(prompt).not.toContain("Instructions");
    expect(prompt).not.toContain("Success Criteria");
    expect(prompt).not.toContain("Available Tools");
    expect(prompt).not.toContain("Knowledge Base");
    expect(prompt).not.toContain("Context from Prior Stages");
  });
});

describe("workflow context injection", () => {
  it("includes campaign name and description when workflowName is provided", () => {
    const result = buildStageSystemPrompt({
      ...baseConfig,
      workflowName: "NYC PE Channel Partner Campaign",
      workflowDescription: "Target private equity firms in NYC with operating partners for channel partnership outreach",
    });
    expect(result).toContain("Campaign: NYC PE Channel Partner Campaign");
    expect(result).toContain("Target private equity firms in NYC");
    expect(result).toContain("MUST target the audience and objectives");
  });

  it("includes campaign name without description when workflowDescription is omitted", () => {
    const result = buildStageSystemPrompt({
      ...baseConfig,
      workflowName: "ABM Campaign",
    });
    expect(result).toContain("Campaign: ABM Campaign");
    expect(result).toContain("MUST target the audience and objectives");
  });

  it("omits campaign section when workflowName is not provided", () => {
    const result = buildStageSystemPrompt(baseConfig);
    expect(result).not.toContain("Campaign:");
  });

  it("places campaign context before the current stage section", () => {
    const result = buildStageSystemPrompt({
      ...baseConfig,
      workflowName: "NYC PE Channel Partner Campaign",
    });
    const campaignIdx = result.indexOf("Campaign: NYC PE Channel Partner Campaign");
    const stageIdx = result.indexOf("Current Stage: Research");
    expect(campaignIdx).toBeLessThan(stageIdx);
  });
});

describe("user identity injection", () => {
  it("includes user identity directive when userProfile is provided", () => {
    const result = buildStageSystemPrompt({
      ...baseConfig,
      userProfile: {
        name: "Josh",
        title: "CEO",
        company: "Blue Orange Digital",
        tone: "professional",
        formalityLevel: "semi-formal",
        preferredSignOff: "Best, Josh",
      },
    });
    expect(result).toContain("<user-identity>");
    expect(result).toContain("Write on behalf of Josh");
    expect(result).toContain("CEO");
    expect(result).toContain("Blue Orange Digital");
    expect(result).toContain("</user-identity>");
  });

  it("omits user identity when userProfile is null", () => {
    const result = buildStageSystemPrompt({
      ...baseConfig,
      userProfile: null,
    });
    expect(result).not.toContain("<user-identity>");
  });

  it("omits user identity when userProfile is undefined", () => {
    const result = buildStageSystemPrompt(baseConfig);
    expect(result).not.toContain("<user-identity>");
  });
});
