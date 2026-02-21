import type { ApprovalService } from "../../services/approval";

export interface SlackActionPayload {
  actions: {
    action_id: string;
    value?: string;
  }[];
  user: {
    id: string;
  };
}

export class InteractionHandler {
  constructor(private readonly approvalService: ApprovalService) {}

  async handleAction(payload: SlackActionPayload): Promise<unknown> {
    const action = payload.actions[0];
    if (!action) {
      throw new Error("No action found in payload");
    }

    const userId = payload.user.id;
    const actionId = action.action_id;

    if (actionId.startsWith("approve_")) {
      const approvalId = actionId.replace("approve_", "");
      return this.handleApprove(approvalId, userId);
    }

    if (actionId.startsWith("reject_")) {
      const approvalId = actionId.replace("reject_", "");
      return this.handleReject(approvalId, userId);
    }

    if (actionId.startsWith("select_")) {
      const parts = actionId.split("_");
      // Format: select_{approvalId}_{option}
      const approvalId = parts[1];
      const selectedOption = action.value ?? parts.slice(2).join("_");
      return this.handleSelection(approvalId, selectedOption, userId);
    }

    if (actionId.startsWith("collaborative_complete_")) {
      const approvalId = actionId.replace("collaborative_complete_", "");
      return this.handleCollaborativeComplete(approvalId, userId);
    }

    throw new Error(`Unknown action: ${actionId}`);
  }

  async handleApprove(approvalId: string, userId: string): Promise<unknown> {
    return this.approvalService.resolve(approvalId, "APPROVED", userId);
  }

  async handleReject(approvalId: string, userId: string): Promise<unknown> {
    return this.approvalService.resolve(approvalId, "REJECTED", userId);
  }

  async handleSelection(
    approvalId: string,
    selectedOption: string,
    userId: string,
  ): Promise<unknown> {
    return this.approvalService.resolve(approvalId, "APPROVED", userId);
  }

  async handleCollaborativeComplete(approvalId: string, userId: string): Promise<unknown> {
    return this.approvalService.resolve(approvalId, "APPROVED", userId);
  }
}
