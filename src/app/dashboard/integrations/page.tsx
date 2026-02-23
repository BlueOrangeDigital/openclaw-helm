import { requireAuth } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { INTEGRATION_NAMES, GOOGLE_INTEGRATIONS } from "@/lib/validation";
import { IntegrationCard } from "@/components/integration-card";
import { SlackWorkspaceConfig } from "@/components/slack-workspace-config";

const INTEGRATIONS_CONFIG = [
  {
    name: "slack" as const,
    displayName: "Slack",
    isGoogleManaged: false,
    fields: [
      {
        key: "botToken",
        label: "Bot Token",
        required: true,
        type: "password" as const,
      },
    ],
  },
  {
    name: "apollo" as const,
    displayName: "Apollo",
    isGoogleManaged: false,
    fields: [
      {
        key: "apiKey",
        label: "API Key",
        required: true,
        type: "password" as const,
      },
    ],
  },
  {
    name: "hubspot" as const,
    displayName: "HubSpot",
    isGoogleManaged: false,
    fields: [
      {
        key: "accessToken",
        label: "Access Token",
        required: true,
        type: "password" as const,
      },
    ],
  },
  {
    name: "google" as const,
    displayName: "Google Workspace",
    isGoogleManaged: true,
    fields: [],
  },
  {
    name: "google-analytics" as const,
    displayName: "Google Analytics",
    isGoogleManaged: true,
    fields: [],
  },
  {
    name: "asana" as const,
    displayName: "Asana",
    isGoogleManaged: false,
    fields: [
      {
        key: "accessToken",
        label: "Access Token",
        required: true,
        type: "password" as const,
      },
    ],
  },
  {
    name: "claude-code" as const,
    displayName: "Claude (Anthropic API)",
    isGoogleManaged: false,
    fields: [
      {
        key: "serviceApiKey",
        label: "API Key (optional if ANTHROPIC_API_KEY is set in env)",
        required: false,
        type: "password" as const,
      },
    ],
  },
  {
    name: "web-research" as const,
    displayName: "Web Research (Built-in)",
    isGoogleManaged: false,
    fields: [],
  },
  {
    name: "luma" as const,
    displayName: "Luma",
    isGoogleManaged: false,
    fields: [
      {
        key: "apiKey",
        label: "API Key",
        required: true,
        type: "password" as const,
      },
    ],
  },
  {
    name: "zest" as const,
    displayName: "Zest",
    isGoogleManaged: false,
    fields: [
      {
        key: "baseUrl",
        label: "Base URL",
        required: true,
        type: "text" as const,
      },
      {
        key: "apiKey",
        label: "API Key",
        required: true,
        type: "password" as const,
      },
    ],
  },
  {
    name: "sanity" as const,
    displayName: "Sanity CMS",
    isGoogleManaged: false,
    fields: [
      {
        key: "projectId",
        label: "Project ID",
        required: true,
        type: "text" as const,
      },
      {
        key: "dataset",
        label: "Dataset",
        required: true,
        type: "text" as const,
      },
      {
        key: "apiToken",
        label: "API Token",
        required: true,
        type: "password" as const,
      },
    ],
  },
];

export default async function IntegrationsPage() {
  const session = await requireAuth();
  const userId = session.user.id;

  const [credentials, googleAccount] = await Promise.all([
    prisma.integrationCredential.findMany({
      where: { userId },
      select: { integration: true, status: true, lastCheckedAt: true },
    }),
    prisma.account.findFirst({
      where: { userId, provider: "google" },
      select: { access_token: true },
    }),
  ]);

  const credMap = new Map(credentials.map((c) => [c.integration, c]));
  const hasGoogleToken = !!googleAccount?.access_token;
  const hasAnthropicKey = !!process.env.ANTHROPIC_API_KEY;

  const integrationStatuses = INTEGRATION_NAMES.map((name) => {
    if ((GOOGLE_INTEGRATIONS as readonly string[]).includes(name)) {
      return {
        name,
        status: hasGoogleToken ? "CONNECTED" : "NOT_CONFIGURED",
        hasCredentials: hasGoogleToken,
        lastCheckedAt: null as string | null,
      };
    }
    if (name === "claude-code" && hasAnthropicKey) {
      const cred = credMap.get(name);
      return {
        name,
        status: cred?.status === "FAILED" ? "FAILED" : "CONNECTED",
        hasCredentials: true,
        lastCheckedAt: cred?.lastCheckedAt?.toISOString() ?? null,
      };
    }
    if (name === "web-research") {
      return {
        name,
        status: "CONNECTED",
        hasCredentials: true,
        lastCheckedAt: null as string | null,
      };
    }
    const cred = credMap.get(name);
    return {
      name,
      status: cred?.status ?? "NOT_CONFIGURED",
      hasCredentials: !!cred,
      lastCheckedAt: cred?.lastCheckedAt?.toISOString() ?? null,
    };
  });

  const statusMap = new Map(integrationStatuses.map((s) => [s.name, s]));

  return (
    <div>
      <h1
        className="mb-6 text-2xl font-bold"
        style={{ fontFamily: "'Syne', sans-serif", color: "var(--text-primary)" }}
      >
        Integrations
      </h1>

      {session.user.role === "ADMIN" && (
        <div className="mb-6">
          <SlackWorkspaceConfig />
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {INTEGRATIONS_CONFIG.map((config) => {
          const statusInfo = statusMap.get(config.name);
          return (
            <IntegrationCard
              key={config.name}
              name={config.name}
              displayName={config.displayName}
              status={statusInfo?.status ?? "NOT_CONFIGURED"}
              hasCredentials={statusInfo?.hasCredentials ?? false}
              lastCheckedAt={statusInfo?.lastCheckedAt ?? null}
              isGoogleManaged={config.isGoogleManaged}
              fields={config.fields}
            />
          );
        })}
      </div>
    </div>
  );
}
