export interface BinaryApprovalPayload {
  approvalId: string;
  title: string;
  description: string;
}

export interface SelectionApprovalPayload {
  approvalId: string;
  title: string;
  rationale: string;
  options: { label: string; value: string }[];
}

export interface CollaborativeApprovalPayload {
  approvalId: string;
  title: string;
  description: string;
  documentUrl: string;
}

export type SlackBlock = Record<string, unknown>;

export class MessageBuilder {
  buildBinaryApproval(payload: BinaryApprovalPayload): SlackBlock[] {
    return [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${payload.title}*\n${payload.description}`,
        },
      },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "Approve" },
            style: "primary",
            action_id: `approve_${payload.approvalId}`,
            value: payload.approvalId,
          },
          {
            type: "button",
            text: { type: "plain_text", text: "Reject" },
            style: "danger",
            action_id: `reject_${payload.approvalId}`,
            value: payload.approvalId,
          },
        ],
      },
    ];
  }

  buildSelectionApproval(payload: SelectionApprovalPayload): SlackBlock[] {
    return [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${payload.title}*\n${payload.rationale}`,
        },
      },
      {
        type: "actions",
        elements: payload.options.map((option) => ({
          type: "button",
          text: { type: "plain_text", text: option.label },
          action_id: `select_${payload.approvalId}_${option.value}`,
          value: option.value,
        })),
      },
    ];
  }

  buildCollaborativeApproval(payload: CollaborativeApprovalPayload): SlackBlock[] {
    return [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${payload.title}*\n${payload.description}`,
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `<${payload.documentUrl}|Open Document>`,
        },
      },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "Done Reviewing" },
            style: "primary",
            action_id: `collaborative_complete_${payload.approvalId}`,
            value: payload.approvalId,
          },
        ],
      },
    ];
  }
}
