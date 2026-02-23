import type { CampaignSummary } from "@/server/services/campaign-summary";

interface UserProfilePrompt {
  name: string;
  title?: string;
  company?: string;
  companyDescription?: string;
  tone?: string;
  formalityLevel?: string;
  preferredSignOff?: string;
  writingStyleSummary?: string;
}

interface ChatPromptConfig {
  personaName: string;
  personalityConfig: Record<string, unknown>;
  workflowName: string;
  currentStage: string | null;
  connectedIntegrations: string[];
  stageDefinition?: {
    name: string;
    description: string;
    tools: string[];
    promptTemplate?: string;
    successCriteria?: string;
  };
  priorStageOutputs?: Record<string, string>;
  userProfile?: UserProfilePrompt | null;
  activeCampaigns?: CampaignSummary[];
  isFirstMessage?: boolean;
}

function buildUserIdentityBlock(profile: UserProfilePrompt): string {
  const lines: string[] = [];
  const nameTitle = [profile.name, profile.title].filter(Boolean).join(", ");
  const nameCompany = profile.company ? `${nameTitle} at ${profile.company}` : nameTitle;
  lines.push(`You are writing on behalf of ${nameCompany}.`);
  if (profile.companyDescription) lines.push(profile.companyDescription);
  const styleParts: string[] = [];
  if (profile.tone) styleParts.push(profile.tone);
  if (profile.formalityLevel) styleParts.push(profile.formalityLevel);
  if (styleParts.length > 0) lines.push(`Communication style: ${styleParts.join(", ")}.`);
  if (profile.preferredSignOff) lines.push(`Sign-off: ${profile.preferredSignOff}.`);
  if (profile.writingStyleSummary) lines.push(`Writing style: ${profile.writingStyleSummary}`);
  return `<user-identity>\n${lines.join("\n")}\n</user-identity>`;
}

function buildCampaignAwarenessBlock(campaigns: CampaignSummary[]): string {
  const lines = campaigns.map(
    (c) => `- ${c.agentName}: ${c.workflowName} — Stage ${c.stageNumber} of ${c.totalStages}: ${c.currentStage ?? "unknown"} (${c.state})`
  );
  return `<active-campaigns>\nYour user has the following active campaigns:\n${lines.join("\n")}\n</active-campaigns>`;
}

export function buildChatSystemPrompt(config: ChatPromptConfig): string {
  const {
    personaName,
    personalityConfig,
    workflowName,
    currentStage,
    connectedIntegrations,
    stageDefinition,
    priorStageOutputs,
  } = config;

  const description = (personalityConfig.description as string) ?? "";

  const stageInfo = currentStage
    ? `You are currently working on the "${workflowName}" workflow, at the "${currentStage}" stage.`
    : `You are currently assigned to the "${workflowName}" workflow.`;

  const integrationInfo =
    connectedIntegrations.length > 0
      ? `You have access to the following integrations and can use them when helpful:\n${connectedIntegrations.map((i) => `- ${i}`).join("\n")}\n\nWhen you use a tool, explain what you're doing and share the result with the user.`
      : "No integrations are currently connected.";

  // Build user identity block (before persona line)
  const userIdentityPart = config.userProfile
    ? `${buildUserIdentityBlock(config.userProfile)}\n\n`
    : "";

  // Build campaign awareness block (after persona line)
  const hasCampaigns = config.activeCampaigns && config.activeCampaigns.length > 0;
  const campaignPart = hasCampaigns
    ? `\n\n${buildCampaignAwarenessBlock(config.activeCampaigns!)}`
    : "";

  let prompt = `${userIdentityPart}You are ${personaName}.${description ? ` ${description}` : ""}${campaignPart}

${stageInfo}

${integrationInfo}`;

  if (stageDefinition) {
    prompt += `

## Current Stage: ${stageDefinition.name}

${stageDefinition.description}`;

    if (stageDefinition.tools.length > 0) {
      prompt += `

**Available tools for this stage:** ${stageDefinition.tools.join(", ")}`;
    }

    if (stageDefinition.successCriteria) {
      prompt += `

**Success criteria:** ${stageDefinition.successCriteria}`;
    }

    if (stageDefinition.promptTemplate) {
      prompt += `

**Stage instructions:** ${stageDefinition.promptTemplate}`;
    }

    if (priorStageOutputs && Object.keys(priorStageOutputs).length > 0) {
      prompt += `

## Prior Stage Outputs`;
      for (const [stageName, output] of Object.entries(priorStageOutputs)) {
        prompt += `

### ${stageName}
${output}`;
      }
    }

    // Unified greeting instructions
    const isFirst = config.isFirstMessage !== false; // default true for backward compat

    if (isFirst && hasCampaigns) {
      prompt += `\n\n## Instructions\n\nGreet the user by name. Briefly mention the current campaign's stage status, then ask if they'd like to: continue with this campaign, check on other campaigns, or work on something else. You have a \`start_workflow_stage\` tool available — use it when the user confirms they want to execute this stage.`;
    } else if (isFirst) {
      prompt += `\n\n## Instructions\n\nGreet the user by name and ask what they'd like to work on. You have a \`start_workflow_stage\` tool available — use it when the user confirms they want to execute this stage.`;
    } else {
      prompt += `\n\n## Instructions\n\nContinue the conversation naturally from where you left off. Reference the current stage context. Do not re-present the routing options. You have a \`start_workflow_stage\` tool available — use it when the user confirms they want to execute this stage.`;
    }
  }

  return prompt;
}
