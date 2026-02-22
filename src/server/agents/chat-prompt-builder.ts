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

  let prompt = `You are ${personaName}.${description ? ` ${description}` : ""}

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

    prompt += `

## Instructions

When starting a new conversation, ask the user if they'd like you to begin working on the current workflow stage or if they have a specific independent task in mind. You have a \`start_workflow_stage\` tool available — use it when the user confirms they want you to execute this stage.`;
  }

  return prompt;
}
