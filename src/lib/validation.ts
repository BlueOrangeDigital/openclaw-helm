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
  ownerUserId: z.string().min(1),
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
