import type { MCPRegistry } from "../integrations/mcp-registry";
import type { CredentialStore } from "../integrations/credential-store";

export interface ClaudeToolDefinition {
  name: string;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export class ToolProvider {
  constructor(
    private readonly registry: MCPRegistry,
    private readonly credentialStore: CredentialStore,
  ) {}

  getToolsForStage(toolNames: string[]): ClaudeToolDefinition[] {
    // toolNames are like "slack.postMessage", "apollo.searchPeople"
    // Map each to a Claude-compatible tool definition
    const tools: ClaudeToolDefinition[] = [];
    for (const fullName of toolNames) {
      const [adapterName, methodName] = fullName.split(".");
      let adapter;
      try {
        adapter = this.registry.getAdapter(adapterName);
      } catch {
        continue;
      }
      const adapterTools = adapter.getAvailableTools();
      const tool = adapterTools.find((t) => t.name === methodName);
      if (!tool) continue;
      tools.push({
        name: fullName.replace(".", "__"),
        description: tool.description,
        input_schema: tool.inputSchema as ClaudeToolDefinition["input_schema"],
      });
    }
    return tools;
  }

  async handleToolCall(
    toolName: string,
    params: Record<string, unknown>,
    userId: string,
  ): Promise<unknown> {
    const normalized = toolName.replace("__", ".");
    const [adapterName, methodName] = normalized.split(".");
    const credentials = await this.credentialStore.retrieve(userId, adapterName);
    const adapter = this.registry.getAdapter(adapterName);
    return adapter.callTool(methodName, params, credentials);
  }
}
