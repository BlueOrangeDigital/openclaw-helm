import { MCPRegistry } from "./mcp-registry";
import { SlackAdapter } from "./slack/adapter";
import { ApolloAdapter } from "./apollo/adapter";
import { HubSpotAdapter } from "./hubspot/adapter";
import { GoogleWorkspaceAdapter } from "./google/adapter";
import { AsanaAdapter } from "./asana/adapter";
import { ClaudeCodeAdapter } from "./claude-code/adapter";
import { GoogleAnalyticsAdapter } from "./google-analytics/adapter";
import { WebResearchAdapter } from "./web-research/adapter";
import { LumaAdapter } from "./luma/adapter";
import { ZestAdapter } from "./zest/adapter";
import { SanityAdapter } from "./sanity/adapter";

export function createDefaultRegistry(): MCPRegistry {
  const registry = new MCPRegistry();

  const adapters = [
    new SlackAdapter(),
    new ApolloAdapter(),
    new HubSpotAdapter(),
    new GoogleWorkspaceAdapter(),
    new GoogleAnalyticsAdapter(),
    new AsanaAdapter(),
    new ClaudeCodeAdapter(),
    new WebResearchAdapter(),
    new LumaAdapter(),
    new ZestAdapter(),
    new SanityAdapter(),
  ];

  for (const adapter of adapters) {
    registry.register(adapter.name, adapter);
  }

  return registry;
}
