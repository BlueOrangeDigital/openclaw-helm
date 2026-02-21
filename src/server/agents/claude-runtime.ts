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
    const tools = this.toolProvider.getToolsForStage(toolNames);
    const messages: Anthropic.MessageParam[] = [
      { role: "user", content: userPrompt },
    ];

    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    const allToolCalls: { name: string; input: Record<string, unknown> }[] = [];

    for (let i = 0; i < maxIterations; i++) {
      const response = await this.client.messages.create({
        model: "claude-sonnet-4-20250514",
        max_tokens: 4096,
        system: systemPrompt,
        messages,
        tools: tools as Anthropic.Tool[],
      });

      totalInputTokens += response.usage.input_tokens;
      totalOutputTokens += response.usage.output_tokens;

      // Check if there are tool_use blocks
      const toolUseBlocks = response.content.filter(
        (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
      );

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

      // Process tool calls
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
