import Anthropic from "@anthropic-ai/sdk";
import type { ToolProvider } from "./tool-provider";

export interface StageExecutionResult {
  output: string;
  tokensUsed: { input: number; output: number };
  toolCalls: { name: string; input: Record<string, unknown> }[];
}

export class ClaudeRuntime {
  private client: Anthropic;

  constructor(
    private readonly toolProvider: ToolProvider,
    apiKey?: string,
  ) {
    this.client = new Anthropic({
      apiKey: apiKey ?? process.env.ANTHROPIC_API_KEY,
    });
  }

  async executeStage(
    systemPrompt: string,
    userPrompt: string,
    toolNames: string[],
    maxIterations = 10,
    userId = "system",
  ): Promise<StageExecutionResult> {
    // Separate web-research tools (handled by Anthropic built-in) from adapter tools
    const adapterToolNames = toolNames.filter((t) => !t.startsWith("web-research."));
    const needsWebSearch = toolNames.some((t) => t.startsWith("web-research."));

    const adapterTools = this.toolProvider.getToolsForStage(adapterToolNames);

    // Build the tools array for the API call
    const tools: Anthropic.Tool[] = [
      ...adapterTools as Anthropic.Tool[],
    ];

    // Add Anthropic's built-in web_search server tool if any web-research tool is needed
    if (needsWebSearch) {
      tools.push({
        type: "web_search_20250305",
        name: "web_search",
      } as unknown as Anthropic.Tool);
    }

    const messages: Anthropic.MessageParam[] = [
      { role: "user", content: userPrompt },
    ];

    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    const allToolCalls: { name: string; input: Record<string, unknown> }[] = [];

    for (let i = 0; i < maxIterations; i++) {
      const response = await this.client.messages.create({
        model: "claude-sonnet-4-20250514",
        max_tokens: 16384,
        system: systemPrompt,
        messages,
        tools,
      });

      totalInputTokens += response.usage.input_tokens;
      totalOutputTokens += response.usage.output_tokens;

      // Check for tool_use blocks (adapter tools that need our handling)
      const toolUseBlocks = response.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
      );

      // Server tool use blocks (web_search) are handled automatically by the API.
      // We just need to track them for logging.
      const serverToolBlocks = response.content.filter(
        (block) => block.type === "server_tool_use",
      );
      for (const block of serverToolBlocks) {
        allToolCalls.push({
          name: (block as { name: string }).name,
          input: (block as { input: Record<string, unknown> }).input ?? {},
        });
      }

      if (toolUseBlocks.length === 0 || response.stop_reason === "end_turn") {
        // Extract text output
        const textBlocks = response.content.filter(
          (block): block is Anthropic.TextBlock => block.type === "text",
        );
        const output = textBlocks.map((b) => b.text).join("\n");

        return {
          output,
          tokensUsed: { input: totalInputTokens, output: totalOutputTokens },
          toolCalls: allToolCalls,
        };
      }

      // Process adapter tool calls
      messages.push({ role: "assistant", content: response.content });

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const toolUse of toolUseBlocks) {
        allToolCalls.push({
          name: toolUse.name,
          input: toolUse.input as Record<string, unknown>,
        });

        try {
          const result = await this.toolProvider.handleToolCall(
            toolUse.name,
            toolUse.input as Record<string, unknown>,
            userId,
          );
          toolResults.push({
            type: "tool_result",
            tool_use_id: toolUse.id,
            content: JSON.stringify(result),
          });
        } catch (error) {
          toolResults.push({
            type: "tool_result",
            tool_use_id: toolUse.id,
            content: `Error: ${error instanceof Error ? error.message : String(error)}`,
            is_error: true,
          });
        }
      }

      messages.push({ role: "user", content: toolResults });
    }

    // If we exhausted iterations, return what we have
    return {
      output: "Max iterations reached",
      tokensUsed: { input: totalInputTokens, output: totalOutputTokens },
      toolCalls: allToolCalls,
    };
  }
}
