export interface StageDefinition {
  name: string;
  description: string;
  tools: string[];
  promptTemplate?: string;
  approvalGate?: {
    type: "BINARY" | "SELECTION" | "COLLABORATIVE";
    approverRoles: string[];
  };
  successCriteria?: string;
  monitoringHook?:
    | string
    | {
        intervalMinutes: number;
        checkType: string;
      };
  transitions: {
    onComplete: string | null; // next stage name, null = workflow complete
    onReject?: string; // stage to return to on rejection
  };
}

export interface WorkflowDefinition {
  name: string;
  description: string;
  version: number;
  stages: StageDefinition[];
  completionCriteria?: string;
}
