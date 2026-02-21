import { BaseAdapter } from "./base-adapter";

export class MCPRegistry {
  private adapters = new Map<string, BaseAdapter>();

  /**
   * Registers an integration adapter by name.
   */
  register(name: string, adapter: BaseAdapter): void {
    this.adapters.set(name, adapter);
  }

  /**
   * Returns the adapter registered under the given name.
   * Throws if not found.
   */
  getAdapter(name: string): BaseAdapter {
    const adapter = this.adapters.get(name);
    if (!adapter) {
      throw new Error(`Adapter "${name}" not found`);
    }
    return adapter;
  }

  /**
   * Returns all registered adapter names.
   */
  listAvailable(): string[] {
    return Array.from(this.adapters.keys());
  }

  /**
   * Dispatches a tool call to the appropriate adapter.
   */
  async callTool(
    name: string,
    method: string,
    params: Record<string, unknown>,
    credentials: Record<string, string>,
  ): Promise<unknown> {
    const adapter = this.getAdapter(name);
    return adapter.callTool(method, params, credentials);
  }
}
