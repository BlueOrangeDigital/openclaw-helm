import type { WorkflowDefinition } from "@/types/workflow";

export const ABM_BDR_WORKFLOW: WorkflowDefinition = {
  name: "ABM BDR Campaign",
  description: "End-to-end Account-Based Marketing campaign workflow with 8 stages",
  version: 1,
  stages: [
    {
      name: "campaign_strategy",
      description: "Research target market and generate comprehensive campaign strategy document",
      tools: ["web-research.search", "google.createDoc", "google.shareDoc"],
      approvalGate: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
      transitions: { onComplete: "icp_research", onReject: "campaign_strategy" },
    },
    {
      name: "icp_research",
      description: "Research and identify Ideal Customer Profile targets using Apollo",
      tools: [
        "apollo.searchPeople",
        "apollo.enrichCompany",
        "web-research.search",
        "google.createSheet",
      ],
      approvalGate: { type: "BINARY", approverRoles: ["OWNER"] },
      transitions: { onComplete: "asset_creation", onReject: "icp_research" },
    },
    {
      name: "asset_creation",
      description:
        "Generate campaign assets — email templates, landing page copy, ad copy, social posts",
      tools: ["claude-code.generateAsset", "google.createDoc"],
      approvalGate: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
      transitions: { onComplete: "landing_page_deploy", onReject: "asset_creation" },
    },
    {
      name: "landing_page_deploy",
      description: "Deploy landing page to CMS with generated content and styling",
      tools: ["claude-code.deployLandingPage"],
      approvalGate: { type: "BINARY", approverRoles: ["OWNER", "ADMIN"] },
      transitions: { onComplete: "hubspot_load", onReject: "asset_creation" },
    },
    {
      name: "hubspot_load",
      description: "Load ICP contacts into HubSpot, create companies and deals",
      tools: [
        "hubspot.createContact",
        "hubspot.createCompany",
        "hubspot.createDeal",
        "apollo.createContact",
      ],
      approvalGate: { type: "BINARY", approverRoles: ["OWNER"] },
      transitions: { onComplete: "sequence_copy", onReject: "hubspot_load" },
    },
    {
      name: "sequence_copy",
      description: "Generate personalized outreach sequences and enroll contacts",
      tools: ["hubspot.enrollInSequence", "claude-code.generateAsset", "google.createDoc"],
      approvalGate: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
      transitions: { onComplete: "campaign_launch", onReject: "sequence_copy" },
    },
    {
      name: "campaign_launch",
      description: "Final pre-launch checklist and campaign activation",
      tools: ["hubspot.enrollInSequence", "slack.postMessage", "asana.createTask"],
      approvalGate: { type: "BINARY", approverRoles: ["OWNER", "ADMIN"] },
      transitions: { onComplete: "monitoring", onReject: "sequence_copy" },
    },
    {
      name: "monitoring",
      description:
        "Monitor campaign metrics, track engagement, and alert on threshold breaches",
      tools: [
        "hubspot.getEngagementMetrics",
        "google-analytics.getPageMetrics",
        "google-analytics.getCampaignMetrics",
        "slack.postMessage",
      ],
      monitoringHook: "daily_metrics_check",
      transitions: { onComplete: null },
    },
  ],
};
