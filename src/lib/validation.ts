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

export const SendChatMessageSchema = z.object({
  conversationId: z.string().optional(),
  message: z.string().min(1).max(10000),
});
export type SendChatMessageInput = z.infer<typeof SendChatMessageSchema>;

export const INTEGRATION_NAMES = [
  "slack", "apollo", "hubspot", "google", "google-analytics",
  "asana", "claude-code", "web-research", "luma", "zest", "sanity",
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
    serviceApiKey: credentialString.optional(),
    baseUrl: safeHttpsUrl.optional(),
  }),
  "web-research": z.object({}),
  luma: z.object({ apiKey: credentialString }),
  zest: z.object({ baseUrl: z.string().url().max(512), apiKey: credentialString }),
  sanity: z.object({
    projectId: credentialString,
    dataset: credentialString,
    apiToken: credentialString,
  }),
};

export function getCredentialSchema(integration: string): z.ZodType | null {
  return integrationCredentialSchemas[integration] ?? null;
}

// --- Skills Marketplace Schemas ---

export const SKILL_CATEGORIES = [
  "RESEARCH", "OUTREACH", "CONTENT", "CRM", "ANALYTICS", "MONITORING", "OTHER",
] as const;

export const SkillCategorySchema = z.enum(SKILL_CATEGORIES);

export const ApprovalConfigSchema = z.object({
  type: z.enum(["BINARY", "SELECTION", "COLLABORATIVE"]),
  approverRoles: z.array(z.enum(["ADMIN", "OWNER"])).min(1),
});
export type ApprovalConfig = z.infer<typeof ApprovalConfigSchema>;

const toolRefPattern = /^[a-z][\w-]*\.[a-zA-Z]\w*$/;

const MonitoringConfigSchema = z.union([
  z.string().min(1).max(100),
  z.object({
    intervalMinutes: z.number().int().positive(),
    checkType: z.string().min(1).max(100),
  }),
]);

export const CreateSkillSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().min(1).max(500),
  category: SkillCategorySchema,
  tools: z.array(z.string().regex(toolRefPattern, "Tool must be 'adapter.method' format")).min(1).max(20),
  promptTemplate: z.string().min(1).max(50000),
  monitoringConfig: MonitoringConfigSchema.optional(),
  approvalDefault: ApprovalConfigSchema.optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
});
export type CreateSkillInput = z.infer<typeof CreateSkillSchema>;

export const UpdateSkillSchema = CreateSkillSchema.partial();
export type UpdateSkillInput = z.infer<typeof UpdateSkillSchema>;

const WorkflowSkillEntrySchema = z.object({
  skillId: z.string().min(1),
  approvalOverride: ApprovalConfigSchema.optional(),
  rejectToSkillId: z.string().min(1).optional(),
});

export const CreateWorkflowSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  skills: z.array(WorkflowSkillEntrySchema).min(1).max(30),
});
export type CreateWorkflowInput = z.infer<typeof CreateWorkflowSchema>;

export const UpdateWorkflowSchema = CreateWorkflowSchema;
export type UpdateWorkflowInput = z.infer<typeof UpdateWorkflowSchema>;

// --- Cost Tracking Dashboard Schemas ---

export const CostQuerySchema = z.object({
  period: z.enum(["day", "week", "month"]).default("day"),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  agentId: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
  workflowTemplateId: z.string().min(1).optional(),
});
export type CostQueryInput = z.infer<typeof CostQuerySchema>;

export const UpdateAgentThresholdsSchema = z.object({
  costBudget: z.number().positive().optional(),
  costWarningThreshold: z.number().min(1).max(100).optional(),
  costPauseThreshold: z.number().min(1).max(200).optional(),
  pollingIntervalMin: z.number().int().min(5).max(1440).optional(),
});
export type UpdateAgentThresholdsInput = z.infer<typeof UpdateAgentThresholdsSchema>;

// --- Drive Sync Schemas ---

export const CreateSyncConfigSchema = z.object({
  personaId: z.string().min(1),
  driveFolderId: z.string().min(1),
  driveFolderName: z.string().optional(),
  syncIntervalMin: z.number().int().min(60).max(10080).default(360),
});
export type CreateSyncConfigInput = z.infer<typeof CreateSyncConfigSchema>;

export const UpdateSyncConfigSchema = z.object({
  enabled: z.boolean().optional(),
  syncIntervalMin: z.number().int().min(60).max(10080).optional(),
  driveFolderName: z.string().optional(),
});
export type UpdateSyncConfigInput = z.infer<typeof UpdateSyncConfigSchema>;

// --- User Profile ---

export const INDUSTRY_OPTIONS = [
  "Technology",
  "Consulting",
  "Healthcare",
  "Finance",
  "Retail",
  "Manufacturing",
  "Education",
  "Media",
  "Real Estate",
  "Other",
] as const;

export const TONE_OPTIONS = ["professional", "casual", "friendly", "authoritative"] as const;

export const FORMALITY_OPTIONS = ["casual", "semi-formal", "formal"] as const;

export const CreateProfileSchema = z.object({
  title: z.string().max(100).optional(),
  company: z.string().max(200).optional(),
  companyDescription: z.string().max(2000).optional(),
  industry: z.enum(INDUSTRY_OPTIONS).optional(),
  tone: z.enum(TONE_OPTIONS).optional(),
  formalityLevel: z.enum(FORMALITY_OPTIONS).optional(),
  preferredSignOff: z.string().max(200).optional(),
});

export const UpdateProfileSchema = CreateProfileSchema;

export const WritingStyleRequestSchema = z.object({
  samples: z.array(z.string().min(1).max(3000)).min(1).max(5),
});

export type CreateProfileInput = z.infer<typeof CreateProfileSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
export type WritingStyleRequest = z.infer<typeof WritingStyleRequestSchema>;

// --- Slack Persona App Schemas ---

// Slack workspace configuration
export const SlackWorkspaceConfigSchema = z.object({
  configToken: z.string().min(1, "Config token is required"),
  refreshToken: z.string().min(1, "Refresh token is required"),
});
export type SlackWorkspaceConfig = z.infer<typeof SlackWorkspaceConfigSchema>;

// Slack OAuth callback
export const SlackOAuthCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});
export type SlackOAuthCallback = z.infer<typeof SlackOAuthCallbackSchema>;

// Slack Events API payload
const SlackMessageEventSchema = z.object({
  type: z.literal("message"),
  user: z.string(),
  text: z.string(),
  channel: z.string(),
  ts: z.string(),
  thread_ts: z.string().optional(),
  bot_id: z.string().optional(),
});

export const SlackEventPayloadSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("url_verification"),
    challenge: z.string(),
  }),
  z.object({
    type: z.literal("event_callback"),
    api_app_id: z.string(),
    team_id: z.string(),
    event: SlackMessageEventSchema,
  }),
]);
export type SlackEventPayload = z.infer<typeof SlackEventPayloadSchema>;
