export interface StageDefinition {
  name: string;
  description: string;
  tools: string[];
  approvalGate?: {
    type: "BINARY" | "SELECTION" | "COLLABORATIVE";
    approverRoles: string[];
  };
  successCriteria?: string;
  monitoringHook?: {
    intervalMinutes: number;
    checkType: string;
  };
  transitions: {
    onComplete: string | null;  // next stage name, null = workflow complete
    onReject?: string;          // stage to return to on rejection
  };
}

export interface WorkflowDefinition {
  stages: StageDefinition[];
  completionCriteria?: string;
}
