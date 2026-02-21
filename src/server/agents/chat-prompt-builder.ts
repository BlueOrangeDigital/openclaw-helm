interface ChatPromptConfig {
  personaName: string;
  personalityConfig: Record<string, unknown>;
  workflowName: string;
  currentStage: string | null;
  connectedIntegrations: string[];
}

export function buildChatSystemPrompt(config: ChatPromptConfig): string {
  const {
    personaName,
    personalityConfig,
    workflowName,
    currentStage,
    connectedIntegrations,
  } = config;

  const description = (personalityConfig.description as string) ?? "";

  const stageInfo = currentStage
    ? `You are currently working on the "${workflowName}" workflow, at the "${currentStage}" stage.`
    : `You are currently assigned to the "${workflowName}" workflow.`;

  const integrationInfo =
    connectedIntegrations.length > 0
      ? `You have access to the following integrations and can use them when helpful:\n${connectedIntegrations.map((i) => `- ${i}`).join("\n")}\n\nWhen you use a tool, explain what you're doing and share the result with the user.`
      : "No integrations are currently connected.";

  return `You are ${personaName}.${description ? ` ${description}` : ""}

${stageInfo}

${integrationInfo}`;
}
