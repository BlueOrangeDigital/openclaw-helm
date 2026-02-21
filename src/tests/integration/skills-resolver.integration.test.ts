import { describe, it, expect, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { WorkflowDefinitionResolver } from "@/server/services/workflow-definition-resolver";
import { ABM_BDR_WORKFLOW } from "@/server/workflows/abm-bdr/definition";

/**
 * Verifies that the skills-based resolver produces StageDefinition[]
 * equivalent to the original hardcoded ABM_BDR_WORKFLOW.stages
 * (with the addition of promptTemplate on each stage).
 */

function buildMockWorkflowSkills() {
  // Mirror the seed data: 8 skills in order, with rejectToSkill overrides
  const skills = [
    {
      name: "campaign_strategy",
      description: "Research target market and generate comprehensive campaign strategy document",
      tools: ["web-research.search", "google.createDoc", "google.shareDoc"],
      promptTemplate: "Research the target market and generate a comprehensive campaign strategy document.",
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
      monitoringConfig: null,
    },
    {
      name: "icp_research",
      description: "Research and identify Ideal Customer Profile targets using Apollo",
      tools: ["apollo.searchPeople", "apollo.enrichCompany", "web-research.search", "google.createSheet"],
      promptTemplate: "Research and identify Ideal Customer Profile targets using Apollo data.",
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
      monitoringConfig: null,
    },
    {
      name: "asset_creation",
      description: "Generate campaign assets — email templates, landing page copy, ad copy, social posts",
      tools: ["claude-code.generateAsset", "google.createDoc"],
      promptTemplate: "Generate campaign assets including email templates, landing page copy, ad copy, and social posts.",
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
      monitoringConfig: null,
    },
    {
      name: "landing_page_deploy",
      description: "Deploy landing page to CMS with generated content and styling",
      tools: ["claude-code.deployLandingPage"],
      promptTemplate: "Deploy the landing page to CMS with the generated content and styling.",
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER", "ADMIN"] },
      monitoringConfig: null,
    },
    {
      name: "hubspot_load",
      description: "Load ICP contacts into HubSpot, create companies and deals",
      tools: ["hubspot.createContact", "hubspot.createCompany", "hubspot.createDeal", "apollo.createContact"],
      promptTemplate: "Load ICP contacts into HubSpot, creating companies and deals as needed.",
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
      monitoringConfig: null,
    },
    {
      name: "sequence_copy",
      description: "Generate personalized outreach sequences and enroll contacts",
      tools: ["hubspot.enrollInSequence", "claude-code.generateAsset", "google.createDoc"],
      promptTemplate: "Generate personalized outreach sequences and enroll contacts.",
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
      monitoringConfig: null,
    },
    {
      name: "campaign_launch",
      description: "Final pre-launch checklist and campaign activation",
      tools: ["hubspot.enrollInSequence", "slack.postMessage", "asana.createTask"],
      promptTemplate: "Execute the final pre-launch checklist and activate the campaign.",
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER", "ADMIN"] },
      monitoringConfig: null,
    },
    {
      name: "monitoring",
      description: "Monitor campaign metrics, track engagement, and alert on threshold breaches",
      tools: ["hubspot.getEngagementMetrics", "google-analytics.getPageMetrics", "google-analytics.getCampaignMetrics", "slack.postMessage"],
      promptTemplate: "Monitor campaign metrics, track engagement, and alert on threshold breaches.",
      approvalDefault: null,
      monitoringConfig: "daily_metrics_check",
    },
  ];

  // Non-linear reject transitions matching the seed
  const rejectMap: Record<string, string> = {
    landing_page_deploy: "asset_creation",
    campaign_launch: "sequence_copy",
  };

  return skills.map((skill, index) => ({
    id: `ws_${index}`,
    workflowTemplateId: "wt_1",
    skillId: `skill_${index}`,
    position: index,
    approvalOverride: null,
    rejectToSkillId: rejectMap[skill.name] ? `skill_${skills.findIndex((s) => s.name === rejectMap[skill.name])}` : null,
    skill,
    rejectToSkill: rejectMap[skill.name]
      ? skills.find((s) => s.name === rejectMap[skill.name])!
      : null,
  }));
}

describe("Skills Resolver Equivalence", () => {
  it("resolver output matches hardcoded ABM_BDR_WORKFLOW stages (plus promptTemplate)", async () => {
    const mockWorkflowSkills = buildMockWorkflowSkills();

    const mockPrisma = {
      workflowSkill: {
        findMany: vi.fn().mockResolvedValue(mockWorkflowSkills),
      },
    } as unknown as PrismaClient;

    const resolver = new WorkflowDefinitionResolver(mockPrisma);
    const resolved = await resolver.resolve("wt_1");

    expect(resolved).toHaveLength(ABM_BDR_WORKFLOW.stages.length);

    for (let i = 0; i < ABM_BDR_WORKFLOW.stages.length; i++) {
      const hardcoded = ABM_BDR_WORKFLOW.stages[i];
      const fromResolver = resolved[i];

      // Name and description must match
      expect(fromResolver.name).toBe(hardcoded.name);
      expect(fromResolver.description).toBe(hardcoded.description);

      // Tools must match
      expect(fromResolver.tools).toEqual(hardcoded.tools);

      // Transitions must match
      expect(fromResolver.transitions.onComplete).toBe(hardcoded.transitions.onComplete);
      expect(fromResolver.transitions.onReject).toBe(hardcoded.transitions.onReject ?? hardcoded.name);

      // Approval gate must match (if present)
      if (hardcoded.approvalGate) {
        expect(fromResolver.approvalGate).toEqual(hardcoded.approvalGate);
      } else {
        expect(fromResolver.approvalGate).toBeUndefined();
      }

      // Monitoring hook must match (if present)
      if (hardcoded.monitoringHook) {
        expect(fromResolver.monitoringHook).toBe(hardcoded.monitoringHook);
      } else {
        expect(fromResolver.monitoringHook).toBeUndefined();
      }

      // Resolver adds promptTemplate (not in hardcoded)
      expect(fromResolver.promptTemplate).toBeDefined();
    }
  });
});
