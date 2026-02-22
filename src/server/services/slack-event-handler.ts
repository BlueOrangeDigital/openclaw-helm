import { WebClient } from "@slack/web-api";
import type { PrismaClient, SlackApp, Persona } from "@prisma/client";
import type { ChatService, ChatCallbacks } from "./chat-service";
import type { CredentialStore } from "@/server/integrations/credential-store";

interface SlackMessageEvent {
  type: "message";
  user: string;
  text: string;
  channel: string;
  ts: string;
  thread_ts?: string;
  bot_id?: string;
}

type SlackAppWithPersona = SlackApp & { persona: Persona };

const DEBOUNCE_MS = 500;

export class SlackEventHandler {
  constructor(
    private prisma: PrismaClient,
    private chatService: ChatService,
    private credentialStore: CredentialStore,
  ) {}

  async handleMessage(
    slackApp: SlackAppWithPersona,
    event: SlackMessageEvent,
    teamId: string,
  ): Promise<void> {
    // 1. Create WebClient with decrypted botToken
    const botToken = this.credentialStore.decrypt(slackApp.botToken ?? "");
    const slack = new WebClient(botToken);

    // 2. Resolve user: SlackUserMapping cache -> users.info fallback
    const userId = await this.resolveUser(slack, event.user, teamId, event.channel);
    if (!userId) {
      return; // Ephemeral message already posted
    }

    // 3. Resolve conversation: SlackThreadMapping lookup or create
    const threadTs = event.thread_ts ?? event.ts;
    const { conversationId, isNew } = await this.resolveConversation(
      slackApp,
      event,
      userId,
      threadTs,
    );

    // 4. Call chatService.processMessage with Slack callbacks
    let responseTs: string | null = null;
    let accumulatedText = "";
    let lastUpdateTime = 0;

    const callbacks: ChatCallbacks = {
      onTextChunk: (text: string) => {
        accumulatedText += text;

        if (!responseTs) {
          // First chunk: post new message in thread
          // We can't await here since the callback is sync,
          // but we'll handle it via the promise chain
          const postPromise = slack.chat.postMessage({
            channel: event.channel,
            thread_ts: event.ts,
            text: accumulatedText,
          });
          postPromise.then((result) => {
            responseTs = result.ts ?? null;
            lastUpdateTime = Date.now();
          }).catch((err) => {
            console.error("Failed to post Slack message:", err);
          });
        } else {
          // Subsequent chunks: debounced update
          const now = Date.now();
          if (now - lastUpdateTime >= DEBOUNCE_MS) {
            lastUpdateTime = now;
            slack.chat.update({
              channel: event.channel,
              ts: responseTs,
              text: accumulatedText,
            }).catch((err) => {
              console.error("Failed to update Slack message:", err);
            });
          }
        }
      },

      onToolCall: (_name: string, _input: Record<string, unknown>) => {
        slack.reactions.add({
          channel: event.channel,
          timestamp: event.ts,
          name: "wrench",
        }).catch((err) => {
          console.error("Failed to add wrench reaction:", err);
        });
      },

      onToolResult: (_name: string, _result: unknown) => {
        slack.reactions.remove({
          channel: event.channel,
          timestamp: event.ts,
          name: "wrench",
        }).catch((err) => {
          console.error("Failed to remove wrench reaction:", err);
        });
      },

      onToolError: (name: string, error: string) => {
        slack.chat.postMessage({
          channel: event.channel,
          thread_ts: event.ts,
          text: `:warning: Tool error (${name}): ${error}`,
        }).catch((err) => {
          console.error("Failed to post tool error:", err);
        });
      },

      onDone: async (result: { conversationId: string; tokensUsed: { input: number; output: number } }) => {
        // Final update with complete text
        if (responseTs) {
          try {
            await slack.chat.update({
              channel: event.channel,
              ts: responseTs,
              text: accumulatedText,
            });
          } catch (err) {
            console.error("Failed to final-update Slack message:", err);
          }
        }

        // Add checkmark reaction
        try {
          await slack.reactions.add({
            channel: event.channel,
            timestamp: event.ts,
            name: "white_check_mark",
          });
        } catch (err) {
          console.error("Failed to add checkmark reaction:", err);
        }

        // Create thread mapping if this was a new conversation
        if (isNew && responseTs) {
          try {
            await this.prisma.slackThreadMapping.create({
              data: {
                slackAppId: slackApp.id,
                threadTs: event.ts,
                channelId: event.channel,
                conversationId: result.conversationId,
              },
            });
          } catch (err) {
            console.error("Failed to create thread mapping:", err);
          }
        }
      },
    };

    await this.chatService.processMessage(
      {
        personaId: slackApp.personaId,
        agentInstanceId: null,
        conversationId,
        userId,
        message: event.text,
      },
      callbacks,
    );
  }

  private async resolveUser(
    slack: WebClient,
    slackUserId: string,
    teamId: string,
    channel: string,
  ): Promise<string | null> {
    // Check cache first
    const cached = await this.prisma.slackUserMapping.findUnique({
      where: {
        slackUserId_slackWorkspaceId: {
          slackUserId,
          slackWorkspaceId: teamId,
        },
      },
    });

    if (cached) {
      return cached.userId;
    }

    // Cache miss: call users.info
    let email: string;
    try {
      const userInfo = await slack.users.info({ user: slackUserId });
      email = userInfo.user?.profile?.email ?? "";
      if (!email) {
        await slack.chat.postEphemeral({
          channel,
          user: slackUserId,
          text: "Could not resolve your identity — no email found in your Slack profile.",
        });
        return null;
      }
    } catch {
      await slack.chat.postEphemeral({
        channel,
        user: slackUserId,
        text: "Unable to resolve your identity. Please try again later.",
      });
      return null;
    }

    // Look up Helm user by email
    const helmUser = await this.prisma.user.findFirst({
      where: { email },
    });

    if (!helmUser) {
      await slack.chat.postEphemeral({
        channel,
        user: slackUserId,
        text: `Your Slack account (${email}) is not linked to a Helm account. Please sign up at Helm first.`,
      });
      return null;
    }

    // Create cache record
    await this.prisma.slackUserMapping.create({
      data: {
        slackUserId,
        slackWorkspaceId: teamId,
        userId: helmUser.id,
        slackEmail: email,
      },
    });

    return helmUser.id;
  }

  private async resolveConversation(
    slackApp: SlackAppWithPersona,
    event: SlackMessageEvent,
    userId: string,
    threadTs: string,
  ): Promise<{ conversationId: string; isNew: boolean }> {
    // Check for existing thread mapping
    const existing = await this.prisma.slackThreadMapping.findFirst({
      where: {
        slackAppId: slackApp.id,
        threadTs,
        channelId: event.channel,
      },
    });

    if (existing) {
      return { conversationId: existing.conversationId, isNew: false };
    }

    // Create new conversation
    const conversation = await this.prisma.chatConversation.create({
      data: {
        personaId: slackApp.personaId,
        userId,
        title: event.text.slice(0, 100),
      },
    });

    return { conversationId: conversation.id, isNew: true };
  }
}
