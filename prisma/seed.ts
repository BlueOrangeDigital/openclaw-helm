import { PrismaClient } from "@prisma/client";
import { WorkflowDefinitionResolver } from "../src/server/services/workflow-definition-resolver";
import {
  CAMPAIGN_STRATEGY_PROMPT,
  ICP_RESEARCH_PROMPT,
  ASSET_PLANNING_PROMPT,
  ASSET_DEPLOYMENT_PROMPT,
  HUBSPOT_LOAD_PROMPT,
  SEQUENCE_COPY_PROMPT,
  CAMPAIGN_LAUNCH_PROMPT,
  MONITORING_PROMPT,
} from "./skill-prompts";

const prisma = new PrismaClient();

async function main() {
  // Create or find a system user for seeding
  const systemUser = await prisma.user.upsert({
    where: { email: "system@blueorange.digital" },
    update: {},
    create: {
      email: "system@blueorange.digital",
      name: "System",
      role: "ADMIN",
    },
  });

  // Create admin user
  await prisma.user.upsert({
    where: { email: "josh@blueorange.digital" },
    update: { role: "ADMIN" },
    create: {
      email: "josh@blueorange.digital",
      name: "Josh Miramant",
      role: "ADMIN",
    },
  });

  // Create 8 Skills — one per ABM BDR stage
  // Rich prompt templates are in ./skill-prompts.ts
  const skillData = [
    {
      name: "campaign_strategy",
      description: "Research target market and generate comprehensive campaign strategy document with audience segments, channel mix, budget allocation, and success metrics",
      category: "RESEARCH" as const,
      tools: ["web-research.search", "google.createDoc", "google.shareDoc"],
      promptTemplate: CAMPAIGN_STRATEGY_PROMPT,
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
    },
    {
      name: "icp_research",
      description: "Score and rank prospects using Direct Sales ICP (9 weighted criteria, 100%) or PE Channel Partner ICP (9 weighted criteria, max 180) with documented evidence per score",
      category: "RESEARCH" as const,
      tools: ["apollo.searchPeople", "apollo.enrichCompany", "web-research.search", "google.createSheet"],
      promptTemplate: ICP_RESEARCH_PROMPT,
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
    },
    {
      name: "asset_planning",
      description: "Read the touchpoint manifest from campaign_strategy and ICP data from icp_research. Generate all campaign content as structured JSON (emails, one-pager briefs, landing page copy, blog posts, webinar details, social posts).",
      category: "CONTENT" as const,
      tools: ["web-research.search"],
      promptTemplate: ASSET_PLANNING_PROMPT,
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
    },
    {
      name: "asset_deployment",
      description: "Create all campaign assets in external systems: Luma events, Sanity CMS pages/posts, Zest one-pagers. Store all URLs and references in stageContext.",
      category: "CONTENT" as const,
      tools: [
        "luma.createEvent",
        "luma.getEvent",
        "sanity.createPage",
        "sanity.createBlogPost",
        "sanity.createInsightArticle",
        "sanity.createEvent",
        "sanity.publish",
        "sanity.getDocument",
        "zest.createRequest",
        "zest.getRequestStatus",
        "zest.approveAndGetPdf",
      ],
      promptTemplate: ASSET_DEPLOYMENT_PROMPT,
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
    },
    {
      name: "hubspot_load",
      description: "Load ICP contacts into HubSpot with deduplication, company-contact association, deal creation, and custom property mapping (icp_score, icp_tier, campaign_source)",
      category: "CRM" as const,
      tools: ["hubspot.createContact", "hubspot.createCompany", "hubspot.createDeal", "apollo.createContact", "apollo.enrichCompany"],
      promptTemplate: HUBSPOT_LOAD_PROMPT,
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
    },
    {
      name: "sequence_copy",
      description: "Generate personalized 5-touch outreach sequences (Day 1/3/7/14/21) with BOD voice rules, per-contact personalization, and audience adaptation",
      category: "OUTREACH" as const,
      tools: ["web-research.search", "apollo.searchPeople", "hubspot.enrollInSequence", "claude-code.generateAsset", "google.createDoc"],
      promptTemplate: SEQUENCE_COPY_PROMPT,
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
    },
    {
      name: "campaign_launch",
      description: "Run 10-item pre-launch checklist, verify tracking and sequences, activate campaign, notify team, and create monitoring tasks",
      category: "OUTREACH" as const,
      tools: ["hubspot.enrollInSequence", "slack.postMessage", "asana.createTask", "google-analytics.getPageMetrics"],
      promptTemplate: CAMPAIGN_LAUNCH_PROMPT,
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER", "ADMIN"] },
    },
    {
      name: "monitoring",
      description: "Track campaign metrics across GA4 and HubSpot, calculate CPL/ROI, compare against thresholds, identify trends, and alert on breaches",
      category: "MONITORING" as const,
      tools: ["hubspot.getEngagementMetrics", "google-analytics.getPageMetrics", "google-analytics.getCampaignMetrics", "slack.postMessage"],
      promptTemplate: MONITORING_PROMPT,
      monitoringConfig: { intervalMinutes: 1440, checkType: "daily_metrics_check" },
    },
  ];

  const skills: Record<string, string> = {};

  for (const data of skillData) {
    const skill = await prisma.skill.upsert({
      where: { name: data.name },
      update: {
        description: data.description,
        category: data.category,
        tools: data.tools,
        promptTemplate: data.promptTemplate,
        ...(data.approvalDefault ? { approvalDefault: data.approvalDefault } : {}),
        ...(data.monitoringConfig ? { monitoringConfig: data.monitoringConfig } : {}),
      },
      create: {
        name: data.name,
        description: data.description,
        category: data.category,
        tools: data.tools,
        promptTemplate: data.promptTemplate,
        ...(data.approvalDefault ? { approvalDefault: data.approvalDefault } : {}),
        ...(data.monitoringConfig ? { monitoringConfig: data.monitoringConfig } : {}),
        createdById: systemUser.id,
      },
    });
    skills[data.name] = skill.id;
  }

  // Create or update the ABM BDR workflow template
  const template = await prisma.workflowTemplate.upsert({
    where: { name_version: { name: "ABM BDR Campaign", version: 1 } },
    update: { description: "End-to-end Account-Based Marketing campaign workflow with 8 stages" },
    create: {
      name: "ABM BDR Campaign",
      description: "End-to-end Account-Based Marketing campaign workflow with 8 stages",
      version: 1,
      stageDefinitions: [],
      createdById: systemUser.id,
    },
  });

  // Delete existing WorkflowSkills for this template (idempotent re-seed)
  await prisma.workflowSkill.deleteMany({
    where: { workflowTemplateId: template.id },
  });

  // Create 8 WorkflowSkill records linking skills in order
  const stageNames = [
    "campaign_strategy",
    "icp_research",
    "asset_planning",
    "asset_deployment",
    "hubspot_load",
    "sequence_copy",
    "campaign_launch",
    "monitoring",
  ];

  // Non-linear reject transitions
  const rejectMap: Record<string, string> = {
    asset_deployment: "asset_planning",
    campaign_launch: "sequence_copy",
  };

  for (let i = 0; i < stageNames.length; i++) {
    const name = stageNames[i];
    await prisma.workflowSkill.create({
      data: {
        workflowTemplateId: template.id,
        skillId: skills[name],
        position: i,
        ...(rejectMap[name] ? { rejectToSkillId: skills[rejectMap[name]] } : {}),
      },
    });
  }

  // Snapshot stageDefinitions via resolver
  const resolver = new WorkflowDefinitionResolver(prisma);
  const resolvedStages = await resolver.resolve(template.id);

  await prisma.workflowTemplate.update({
    where: { id: template.id },
    data: { stageDefinitions: JSON.parse(JSON.stringify(resolvedStages)) },
  });

  console.log(`Seed complete: ${Object.keys(skills).length} skills, 1 workflow template with ${stageNames.length} stages`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
