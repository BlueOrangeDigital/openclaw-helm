export interface KnowledgeDocSnippet {
  title: string;
  content: string;
}

export interface StagePromptConfig {
  personaName: string;
  personalityConfig: Record<string, unknown>;
  stageName: string;
  stageDescription: string;
  promptTemplate?: string;
  tools: string[];
  successCriteria?: string;
  knowledgeDocs: KnowledgeDocSnippet[];
  priorStageOutputs: Record<string, string>;
}

export function buildStageSystemPrompt(config: StagePromptConfig): string {
  const {
    personaName,
    personalityConfig,
    stageName,
    stageDescription,
    promptTemplate,
    tools,
    successCriteria,
    knowledgeDocs,
    priorStageOutputs,
  } = config;

  const description = (personalityConfig.description as string) ?? "";
  const sections: string[] = [];

  // Identity
  sections.push(`You are ${personaName}.${description ? ` ${description}` : ""}`);

  // Current stage
  sections.push(`## Current Stage: ${stageName}\n\n${stageDescription}`);

  // Stage-specific instructions
  if (promptTemplate) {
    sections.push(`## Instructions\n\n${promptTemplate}`);
  }

  // Available tools
  if (tools.length > 0) {
    sections.push(
      `## Available Tools\n\n${tools.map((t) => `- ${t}`).join("\n")}\n\nUse these tools to accomplish the stage objectives. Explain what you're doing as you work.`,
    );
  }

  // Success criteria
  if (successCriteria) {
    sections.push(
      `## Success Criteria\n\n${successCriteria}\n\nWhen you have met these criteria, summarize your results.`,
    );
  }

  // Knowledge base context
  if (knowledgeDocs.length > 0) {
    const docs = knowledgeDocs
      .map((d) => `### ${d.title}\n\n${d.content}`)
      .join("\n\n");
    sections.push(`## Knowledge Base\n\n${docs}`);
  }

  // Prior stage outputs
  const priorEntries = Object.entries(priorStageOutputs);
  if (priorEntries.length > 0) {
    const outputs = priorEntries
      .map(([stage, output]) => `### ${stage}\n\n${output}`)
      .join("\n\n");
    sections.push(`## Context from Prior Stages\n\n${outputs}`);
  }

  return sections.join("\n\n");
}
