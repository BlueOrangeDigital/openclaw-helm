import { z } from "zod";

export const AgentState = {
  CREATED: "CREATED",
  RUNNING: "RUNNING",
  BLOCKED: "BLOCKED",
  PAUSED: "PAUSED",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  ARCHIVED: "ARCHIVED",
} as const;

export const ApprovalType = {
  BINARY: "BINARY",
  SELECTION: "SELECTION",
  COLLABORATIVE: "COLLABORATIVE",
} as const;

export const ApprovalStatus = {
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  ESCALATED: "ESCALATED",
} as const;

export const CreatePersonaSchema = z.object({
  name: z.string().min(1).max(100),
  ownerUserId: z.string().min(1).optional(),
  personalityConfig: z.record(z.string(), z.unknown()).optional().default({}),
  avatarUrl: z.string().url().optional(),
  slackChannelId: z.string().optional(),
  defaultWorkflowId: z.string().optional(),
});

export const CreateAgentSchema = z.object({
  personaId: z.string().min(1),
  workflowTemplateId: z.string().min(1),
  workflowVersion: z.number().int().positive(),
  pollingIntervalMin: z.number().int().min(5).max(1440).default(30),
  costBudget: z.number().positive().default(10.0),
});

export const UpdateAgentStateSchema = z.object({
  state: z.enum([
    "CREATED", "RUNNING", "BLOCKED", "PAUSED",
    "COMPLETED", "FAILED", "ARCHIVED",
  ] as const),
  currentStage: z.string().optional(),
  stageContext: z.record(z.string(), z.unknown()).optional(),
});

export const CreateApprovalSchema = z.object({
  agentInstanceId: z.string().min(1),
  stageName: z.string().min(1),
  approvalType: z.enum(["BINARY", "SELECTION", "COLLABORATIVE"] as const),
  payload: z.record(z.string(), z.unknown()).default({}),
  approverUserId: z.string().min(1),
});

export type CreatePersonaInput = z.infer<typeof CreatePersonaSchema>;
export type CreateAgentInput = z.infer<typeof CreateAgentSchema>;
export type UpdateAgentStateInput = z.infer<typeof UpdateAgentStateSchema>;
export type CreateApprovalInput = z.infer<typeof CreateApprovalSchema>;

export const INTEGRATION_NAMES = [
  "slack", "apollo", "hubspot", "google", "google-analytics",
  "asana", "claude-code", "web-research",
] as const;

export type IntegrationName = (typeof INTEGRATION_NAMES)[number];

export const GOOGLE_INTEGRATIONS: readonly IntegrationName[] = [
  "google",
  "google-analytics",
] as const;

export const IntegrationNameSchema = z.enum(INTEGRATION_NAMES);

/** Validates that a URL is HTTPS and not targeting private/internal networks. */
const safeHttpsUrl = z
  .string()
  .url()
  .max(512)
  .refine((url) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") return false;
      const hostname = parsed.hostname.toLowerCase();
      if (hostname === "localhost" || hostname === "127.0.0.1") return false;
      if (hostname.startsWith("10.")) return false;
      if (hostname.startsWith("192.168.")) return false;
      if (/^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) return false;
      if (hostname === "169.254.169.254") return false;
      if (hostname === "[::1]" || hostname === "0.0.0.0") return false;
      return true;
    } catch {
      return false;
    }
  }, "Must be a public HTTPS URL");

const credentialString = z.string().min(1).max(2048);

const integrationCredentialSchemas: Record<string, z.ZodType> = {
  slack: z.object({ botToken: credentialString }),
  apollo: z.object({ apiKey: credentialString }),
  hubspot: z.object({ accessToken: credentialString }),
  asana: z.object({ accessToken: credentialString }),
  "claude-code": z.object({
    serviceApiKey: credentialString,
    baseUrl: safeHttpsUrl.optional(),
  }),
  "web-research": z.object({
    apiKey: z.string().max(2048).optional(),
  }),
};

export function getCredentialSchema(integration: string): z.ZodType | null {
  return integrationCredentialSchemas[integration] ?? null;
}
