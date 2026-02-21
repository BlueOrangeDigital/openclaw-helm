import { BaseAdapter, ToolDefinition } from "../base-adapter";

/**
 * Web research adapter backed by Anthropic's built-in web_search server tool.
 * No external API or credentials needed -- the search is handled server-side
 * by the Anthropic API when the ClaudeRuntime includes the web_search tool.
 *
 * This adapter exists so that skills can reference "web-research.search" in
 * their tools array and the registry/validation can resolve it. The actual
 * search execution happens inside ClaudeRuntime, not via callTool.
 */
export class WebResearchAdapter extends BaseAdapter {
  readonly name = "web-research";

  /** Always healthy -- built into the Anthropic API. */
  async healthCheck(_credentials: Record<string, string>): Promise<boolean> {
    return true;
  }

  async callTool(method: string, _params: Record<string, unknown>, _credentials?: Record<string, string>): Promise<unknown> {
    // This should never be called directly -- web search is handled by the
    // Anthropic API as a server-side tool. If it is called, return a helpful
    // message rather than throwing.
    return {
      note: `web-research.${method} is handled by Anthropic's built-in web_search tool. No external call needed.`,
    };
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "search",
        description: "Search the web for information (handled by Anthropic built-in web_search)",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string", description: "Search query" },
          },
          required: ["query"],
        },
      },
    ];
  }
}
