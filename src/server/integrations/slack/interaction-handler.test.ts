import { describe, it, expect, beforeEach, vi } from "vitest";
import { InteractionHandler, SlackActionPayload } from "./interaction-handler";
import type { ApprovalService } from "../../services/approval";

const mockResolve = vi.fn().mockResolvedValue({ id: "apr-001", status: "APPROVED" });

const mockApprovalService = {
  resolve: mockResolve,
  create: vi.fn(),
  escalate: vi.fn(),
  findPending: vi.fn(),
  findByAgent: vi.fn(),
} as unknown as ApprovalService;

describe("InteractionHandler", () => {
  let handler: InteractionHandler;

  beforeEach(() => {
    vi.clearAllMocks();
    handler = new InteractionHandler(mockApprovalService);
  });

  describe("handleAction", () => {
    it("routes approve action correctly", async () => {
      const payload: SlackActionPayload = {
        actions: [{ action_id: "approve_apr-001", value: "apr-001" }],
        user: { id: "U123" },
      };

      await handler.handleAction(payload);
      expect(mockResolve).toHaveBeenCalledWith("apr-001", "APPROVED", "U123");
    });

    it("routes reject action correctly", async () => {
      const payload: SlackActionPayload = {
        actions: [{ action_id: "reject_apr-002", value: "apr-002" }],
        user: { id: "U456" },
      };

      await handler.handleAction(payload);
      expect(mockResolve).toHaveBeenCalledWith("apr-002", "REJECTED", "U456");
    });

    it("routes selection action correctly", async () => {
      const payload: SlackActionPayload = {
        actions: [{ action_id: "select_apr-003_optionA", value: "optionA" }],
        user: { id: "U789" },
      };

      await handler.handleAction(payload);
      expect(mockResolve).toHaveBeenCalledWith("apr-003", "APPROVED", "U789");
    });

    it("routes collaborative complete action correctly", async () => {
      const payload: SlackActionPayload = {
        actions: [{ action_id: "collaborative_complete_apr-004", value: "apr-004" }],
        user: { id: "U321" },
      };

      await handler.handleAction(payload);
      expect(mockResolve).toHaveBeenCalledWith("apr-004", "APPROVED", "U321");
    });

    it("throws for unknown action", async () => {
      const payload: SlackActionPayload = {
        actions: [{ action_id: "unknown_action" }],
        user: { id: "U123" },
      };

      await expect(handler.handleAction(payload)).rejects.toThrow("Unknown action: unknown_action");
    });

    it("throws when no actions present", async () => {
      const payload: SlackActionPayload = {
        actions: [],
        user: { id: "U123" },
      };

      await expect(handler.handleAction(payload)).rejects.toThrow("No action found in payload");
    });
  });

  describe("handleApprove", () => {
    it("calls approvalService.resolve with APPROVED", async () => {
      await handler.handleApprove("apr-001", "U123");
      expect(mockResolve).toHaveBeenCalledWith("apr-001", "APPROVED", "U123");
    });
  });

  describe("handleReject", () => {
    it("calls approvalService.resolve with REJECTED", async () => {
      await handler.handleReject("apr-001", "U123");
      expect(mockResolve).toHaveBeenCalledWith("apr-001", "REJECTED", "U123");
    });
  });

  describe("handleSelection", () => {
    it("calls approvalService.resolve with APPROVED", async () => {
      await handler.handleSelection("apr-001", "optionA", "U123");
      expect(mockResolve).toHaveBeenCalledWith("apr-001", "APPROVED", "U123");
    });
  });

  describe("handleCollaborativeComplete", () => {
    it("calls approvalService.resolve with APPROVED", async () => {
      await handler.handleCollaborativeComplete("apr-001", "U123");
      expect(mockResolve).toHaveBeenCalledWith("apr-001", "APPROVED", "U123");
    });
  });

  describe("unauthorized user", () => {
    it("propagates error from ApprovalService when user is unauthorized", async () => {
      mockResolve.mockRejectedValueOnce(
        new Error("User U999 is not authorized to resolve this approval"),
      );

      await expect(handler.handleApprove("apr-001", "U999")).rejects.toThrow(
        "User U999 is not authorized to resolve this approval",
      );
    });
  });
});
