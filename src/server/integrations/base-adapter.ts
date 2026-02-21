export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export abstract class BaseAdapter {
  abstract readonly name: string;

  /**
   * Verifies that the provided credentials are valid.
   */
  abstract healthCheck(
    credentials: Record<string, string>
  ): Promise<boolean>;

  /**
   * Executes a tool method with the given parameters.
   */
  abstract callTool(
    method: string,
    params: Record<string, unknown>,
    credentials?: Record<string, string>,
  ): Promise<unknown>;

  /**
   * Returns the list of tools this adapter provides.
   */
  abstract getAvailableTools(): ToolDefinition[];
}
