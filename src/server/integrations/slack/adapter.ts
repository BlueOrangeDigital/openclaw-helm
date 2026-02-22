import { WebClient } from "@slack/web-api";
import { BaseAdapter, ToolDefinition } from "../base-adapter";

export class SlackAdapter extends BaseAdapter {
  readonly name = "slack";
  private client: WebClient | null = null;

  private getClient(token?: string): WebClient {
    if (token) {
      this.client = new WebClient(token);
    }
    if (!this.client) {
      throw new Error("Slack client not initialized. Call healthCheck first or provide a token.");
    }
    return this.client;
  }

  async healthCheck(credentials: Record<string, string>): Promise<boolean> {
    try {
      const client = new WebClient(credentials.botToken);
      const result = await client.auth.test();
      if (result.ok) {
        this.client = client;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async callTool(method: string, params: Record<string, unknown>, credentials?: Record<string, string>): Promise<unknown> {
    if (credentials?.botToken) this.getClient(credentials.botToken);
    switch (method) {
      case "postMessage":
        return this.postMessage(
          params.channel as string,
          params.text as string,
          params.blocks as Record<string, unknown>[] | undefined,
        );
      case "postThread":
        return this.postThread(
          params.channel as string,
          params.threadTs as string,
          params.text as string,
          params.blocks as Record<string, unknown>[] | undefined,
        );
      case "postInteractiveMessage":
        return this.postInteractiveMessage(
          params.channel as string,
          params.text as string,
          params.actions as Record<string, unknown>[],
        );
      default:
        throw new Error(`Unknown method: ${method}`);
    }
  }

  getAvailableTools(): ToolDefinition[] {
    return [
      {
        name: "postMessage",
        description: "Sends a message to a Slack channel",
        inputSchema: {
          type: "object",
          properties: {
            channel: { type: "string", description: "Channel ID" },
            text: { type: "string", description: "Message text" },
            blocks: {
              type: "array",
              description: "Optional Block Kit blocks",
            },
          },
          required: ["channel", "text"],
        },
      },
      {
        name: "postThread",
        description: "Replies in a Slack thread",
        inputSchema: {
          type: "object",
          properties: {
            channel: { type: "string", description: "Channel ID" },
            threadTs: {
              type: "string",
              description: "Thread timestamp to reply to",
            },
            text: { type: "string", description: "Message text" },
            blocks: {
              type: "array",
              description: "Optional Block Kit blocks",
            },
          },
          required: ["channel", "threadTs", "text"],
        },
      },
      {
        name: "postInteractiveMessage",
        description: "Posts a message with interactive buttons/blocks",
        inputSchema: {
          type: "object",
          properties: {
            channel: { type: "string", description: "Channel ID" },
            text: { type: "string", description: "Fallback text" },
            actions: {
              type: "array",
              description: "Action elements (buttons, selects, etc.)",
            },
          },
          required: ["channel", "text", "actions"],
        },
      },
    ];
  }

  async postMessage(
    channel: string,
    text: string,
    blocks?: Record<string, unknown>[],
  ): Promise<unknown> {
    const client = this.getClient();
    return client.chat.postMessage({ channel, text, blocks: blocks as never });
  }

  async postThread(
    channel: string,
    threadTs: string,
    text: string,
    blocks?: Record<string, unknown>[],
  ): Promise<unknown> {
    const client = this.getClient();
    return client.chat.postMessage({
      channel,
      text,
      thread_ts: threadTs,
      blocks: blocks as never,
    });
  }

  async postInteractiveMessage(
    channel: string,
    text: string,
    actions: Record<string, unknown>[],
  ): Promise<unknown> {
    const client = this.getClient();
    const blocks = [
      {
        type: "section",
        text: { type: "mrkdwn", text },
      },
      {
        type: "actions",
        elements: actions,
      },
    ];
    return client.chat.postMessage({ channel, text, blocks: blocks as never });
  }
}
