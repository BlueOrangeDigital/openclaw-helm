# Agent Chat Interface Design

**Date**: 2026-02-21
**Status**: Approved

## Overview

Add a chat interface to Helm so users can converse with their agent personas in real-time. The agent has access to all connected integrations (Slack, Asana, etc.) as tools during the conversation. Messages are persisted to the database, responses stream token-by-token, and tool calls are displayed inline as collapsible cards.

## Data Model

### ChatConversation

Groups messages per agent session.

| Column | Type | Notes |
|--------|------|-------|
| id | String (cuid) | PK |
| agentInstanceId | String | FK to AgentInstance |
| userId | String | FK to User |
| title | String | Auto-generated from first user message |
| createdAt | DateTime | |
| updatedAt | DateTime | |

One agent can have multiple conversations.

### ChatMessage

Individual messages in a conversation.

| Column | Type | Notes |
|--------|------|-------|
| id | String (cuid) | PK |
| conversationId | String | FK to ChatConversation |
| role | String | "user", "assistant", or "tool_result" |
| content | String (Text) | Message text |
| toolCalls | Json | Array of `{name, input, result}` — only on assistant messages that invoked tools |
| tokensUsed | Json | `{input, output}` — only on assistant messages |
| createdAt | DateTime | |

Tool call/result pairs are stored as metadata on the assistant message rather than as separate rows.

## API Routes

### POST /api/agents/[id]/chat

Send a message and get a streaming response.

**Request body**: `{ conversationId?: string, message: string }`

- If no `conversationId`, creates a new conversation (title = truncated first message)
- Loads conversation history from DB, appends user message
- Builds Anthropic API call with persona system prompt, full message history, and all connected integration tools
- Streams response via `ReadableStream` using Anthropic streaming API
- When a `tool_use` block arrives: pauses streaming, executes tool via `ToolProvider.handleToolCall()`, sends result back to Claude, continues streaming
- After stream completes: persists assistant message (with tool calls + token usage) to DB

**Stream format** (newline-delimited JSON):

```
{"type":"text","content":"Let me create that task..."}
{"type":"tool_call","name":"asana.createTask","input":{...}}
{"type":"tool_result","name":"asana.createTask","result":{...}}
{"type":"text","content":"Done! I created the task."}
{"type":"done","tokensUsed":{"input":1200,"output":340}}
```

### GET /api/agents/[id]/chat

List conversations for an agent. Returns `[{id, title, createdAt, updatedAt}]`.

### GET /api/agents/[id]/chat/[conversationId]

Load messages for a conversation. Returns `{conversation, messages[]}`.

## System Prompt Construction

Built dynamically per request from:

1. **Persona identity**: name + `personalityConfig` JSON
2. **Workflow context**: workflow name + current stage (informational, not constraining)
3. **Tool instructions**: dynamically lists connected integrations and their capabilities

```
You are {persona.name}. {personalityConfig.description}

You are currently working on the "{workflow.name}" workflow, at the "{currentStage}" stage.

You have access to the following integrations and can use them when helpful:
- slack: send messages, reply in threads
- asana: create/update tasks, add comments, get projects

When you use a tool, explain what you're doing and share the result with the user.
```

Available tools are built from user's connected integrations (status = CONNECTED), not hardcoded.

## UI

### Page: `/dashboard/agents/[id]/chat`

Linked from agent detail page via a "Chat" button next to agent controls.

**Layout**:
- **Left sidebar**: conversation list (title + date), "New conversation" button
- **Main area**: chat message stream
  - User messages: right-aligned, blue background
  - Assistant messages: left-aligned, white background
  - Tool calls: collapsible cards between text blocks. Collapsed shows tool name + status icon. Expanded shows input params + result JSON.
  - Streaming indicator: text appends in real-time. During tool execution, shows "Calling asana.createTask..." indicator.
- **Bottom**: text input + send button, disabled while streaming

### Components

| Component | Type | Purpose |
|-----------|------|---------|
| `ChatPage` | Server | Loads agent + conversations, renders client shell |
| `ChatInterface` | Client | Manages streaming state, message display, input |
| `ChatMessage` | Client | Renders a single user or assistant message |
| `ToolCallCard` | Client | Collapsible card for tool invocations |
| `ConversationSidebar` | Client | Conversation list + new conversation button |

### Scope exclusions

No markdown rendering, file uploads, message editing, or regeneration. Text in, streaming text + tool cards out.

## Architecture Notes

- Reuses existing `ToolProvider` and `MCPRegistry` for tool execution
- Reuses existing `CredentialStore` for retrieving user credentials
- Does NOT reuse `ClaudeRuntime` directly — the chat API route handles streaming itself using the Anthropic SDK's streaming API, since `ClaudeRuntime.executeStage()` is non-streaming
- Tool scope: all tools from all connected integrations, not limited to workflow stage tools
- Cost tracking: token usage from each assistant response should be added to the agent's `costSpent`
