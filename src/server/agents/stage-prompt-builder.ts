export interface KnowledgeDocSnippet {
  title: string;
  content: string;
}

export interface StagePromptConfig {
  personaName: string;
  personalityConfig: Record<string, unknown>;
  workflowName?: string;
  workflowDescription?: string;
  stageName: string;
  stageDescription: string;
  promptTemplate?: string;
  tools: string[];
  successCriteria?: string;
  knowledgeDocs: KnowledgeDocSnippet[];
  priorStageOutputs: Record<string, string>;
  userProfile?: {
    name: string;
    title?: string;
    company?: string;
    tone?: string;
    formalityLevel?: string;
    preferredSignOff?: string;
  } | null;
}

export function buildStageSystemPrompt(config: StagePromptConfig): string {
  const {
    personaName,
    personalityConfig,
    workflowName,
    workflowDescription,
    stageName,
    stageDescription,
    promptTemplate,
    tools,
    successCriteria,
    knowledgeDocs,
    priorStageOutputs,
    userProfile,
  } = config;

  const description = (personalityConfig.description as string) ?? "";
  const sections: string[] = [];

  // Identity
  sections.push(`You are ${personaName}.${description ? ` ${description}` : ""}`);

  // User identity
  if (userProfile) {
    const parts: string[] = [`Write on behalf of ${userProfile.name}`];
    if (userProfile.title && userProfile.company) {
      parts.push(`, ${userProfile.title} at ${userProfile.company}`);
    } else if (userProfile.title) {
      parts.push(`, ${userProfile.title}`);
    } else if (userProfile.company) {
      parts.push(` at ${userProfile.company}`);
    }
    parts.push(".");

    const styleParts: string[] = [];
    if (userProfile.tone) styleParts.push(userProfile.tone);
    if (userProfile.formalityLevel) styleParts.push(userProfile.formalityLevel);
    if (styleParts.length > 0) {
      parts.push(` Match their communication style: ${styleParts.join(", ")}.`);
    }

    if (userProfile.preferredSignOff) {
      parts.push(` Use sign-off: ${userProfile.preferredSignOff}.`);
    }

    sections.push(`<user-identity>\n${parts.join("")}\n</user-identity>`);
  }

  // Workflow / campaign context
  if (workflowName) {
    const descPart = workflowDescription ? `\n\n${workflowDescription}` : "";
    sections.push(`## Campaign: ${workflowName}${descPart}\n\nAll research, outreach, and tool queries for this stage MUST target the audience and objectives described in this campaign. Use the campaign name and description to guide your search queries, filters, and criteria.`);
  }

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
