import { describe, it, expect } from "vitest";
import { MessageBuilder } from "./message-builder";
import type {
  BinaryApprovalPayload,
  SelectionApprovalPayload,
  CollaborativeApprovalPayload,
} from "./message-builder";

describe("MessageBuilder", () => {
  const builder = new MessageBuilder();

  describe("buildBinaryApproval", () => {
    const payload: BinaryApprovalPayload = {
      approvalId: "apr-001",
      title: "Deploy to Production",
      description: "Agent wants to deploy v1.2.3 to production.",
    };

    it("returns blocks array with section and actions", () => {
      const blocks = builder.buildBinaryApproval(payload);
      expect(blocks).toHaveLength(2);
      expect(blocks[0]).toHaveProperty("type", "section");
      expect(blocks[1]).toHaveProperty("type", "actions");
    });

    it("includes the title and description in the section", () => {
      const blocks = builder.buildBinaryApproval(payload);
      const section = blocks[0] as { text: { text: string } };
      expect(section.text.text).toContain(payload.title);
      expect(section.text.text).toContain(payload.description);
    });

    it("has approve and reject buttons", () => {
      const blocks = builder.buildBinaryApproval(payload);
      const actions = blocks[1] as { elements: { text: { text: string }; action_id: string; style?: string }[] };
      expect(actions.elements).toHaveLength(2);

      const approveBtn = actions.elements[0];
      expect(approveBtn.text.text).toBe("Approve");
      expect(approveBtn.action_id).toBe("approve_apr-001");
      expect(approveBtn.style).toBe("primary");

      const rejectBtn = actions.elements[1];
      expect(rejectBtn.text.text).toBe("Reject");
      expect(rejectBtn.action_id).toBe("reject_apr-001");
      expect(rejectBtn.style).toBe("danger");
    });

    it("includes the approvalId as button values", () => {
      const blocks = builder.buildBinaryApproval(payload);
      const actions = blocks[1] as { elements: { value: string }[] };
      expect(actions.elements[0].value).toBe("apr-001");
      expect(actions.elements[1].value).toBe("apr-001");
    });
  });

  describe("buildSelectionApproval", () => {
    const payload: SelectionApprovalPayload = {
      approvalId: "apr-002",
      title: "Choose Strategy",
      rationale: "Agent recommends option A because of XYZ.",
      options: [
        { label: "Option A", value: "a" },
        { label: "Option B", value: "b" },
        { label: "Option C", value: "c" },
      ],
    };

    it("returns blocks array with section and actions", () => {
      const blocks = builder.buildSelectionApproval(payload);
      expect(blocks).toHaveLength(2);
      expect(blocks[0]).toHaveProperty("type", "section");
      expect(blocks[1]).toHaveProperty("type", "actions");
    });

    it("includes title and rationale in section", () => {
      const blocks = builder.buildSelectionApproval(payload);
      const section = blocks[0] as { text: { text: string } };
      expect(section.text.text).toContain(payload.title);
      expect(section.text.text).toContain(payload.rationale);
    });

    it("has one button per option", () => {
      const blocks = builder.buildSelectionApproval(payload);
      const actions = blocks[1] as { elements: { text: { text: string }; action_id: string; value: string }[] };
      expect(actions.elements).toHaveLength(3);

      expect(actions.elements[0].text.text).toBe("Option A");
      expect(actions.elements[0].action_id).toBe("select_apr-002_a");
      expect(actions.elements[0].value).toBe("a");

      expect(actions.elements[1].text.text).toBe("Option B");
      expect(actions.elements[2].text.text).toBe("Option C");
    });
  });

  describe("buildCollaborativeApproval", () => {
    const payload: CollaborativeApprovalPayload = {
      approvalId: "apr-003",
      title: "Review Document",
      description: "Please review the strategy document.",
      documentUrl: "https://docs.google.com/document/d/abc123",
    };

    it("returns blocks with section, link, and actions", () => {
      const blocks = builder.buildCollaborativeApproval(payload);
      expect(blocks).toHaveLength(3);
      expect(blocks[0]).toHaveProperty("type", "section");
      expect(blocks[1]).toHaveProperty("type", "section");
      expect(blocks[2]).toHaveProperty("type", "actions");
    });

    it("includes title and description", () => {
      const blocks = builder.buildCollaborativeApproval(payload);
      const section = blocks[0] as { text: { text: string } };
      expect(section.text.text).toContain(payload.title);
      expect(section.text.text).toContain(payload.description);
    });

    it("includes document link", () => {
      const blocks = builder.buildCollaborativeApproval(payload);
      const linkSection = blocks[1] as { text: { text: string } };
      expect(linkSection.text.text).toContain(payload.documentUrl);
      expect(linkSection.text.text).toContain("Open Document");
    });

    it("has Done Reviewing button", () => {
      const blocks = builder.buildCollaborativeApproval(payload);
      const actions = blocks[2] as { elements: { text: { text: string }; action_id: string; style: string }[] };
      expect(actions.elements).toHaveLength(1);

      const btn = actions.elements[0];
      expect(btn.text.text).toBe("Done Reviewing");
      expect(btn.action_id).toBe("collaborative_complete_apr-003");
      expect(btn.style).toBe("primary");
    });
  });
});
