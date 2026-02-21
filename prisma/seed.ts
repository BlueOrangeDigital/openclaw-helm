import { PrismaClient } from "@prisma/client";
import { WorkflowDefinitionResolver } from "../src/server/services/workflow-definition-resolver";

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
  const skillData = [
    {
      name: "campaign_strategy",
      description: "Research target market and generate comprehensive campaign strategy document",
      category: "RESEARCH" as const,
      tools: ["web-research.search", "google.createDoc", "google.shareDoc"],
      promptTemplate: "Research the target market and generate a comprehensive campaign strategy document.",
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
    },
    {
      name: "icp_research",
      description: "Research and identify Ideal Customer Profile targets using Apollo",
      category: "RESEARCH" as const,
      tools: ["apollo.searchPeople", "apollo.enrichCompany", "web-research.search", "google.createSheet"],
      promptTemplate: "Research and identify Ideal Customer Profile targets using Apollo data.",
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
    },
    {
      name: "asset_creation",
      description: "Generate campaign assets — email templates, landing page copy, ad copy, social posts",
      category: "CONTENT" as const,
      tools: ["claude-code.generateAsset", "google.createDoc"],
      promptTemplate: "Generate campaign assets including email templates, landing page copy, ad copy, and social posts.",
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
    },
    {
      name: "landing_page_deploy",
      description: "Deploy landing page to CMS with generated content and styling",
      category: "CONTENT" as const,
      tools: ["claude-code.deployLandingPage"],
      promptTemplate: "Deploy the landing page to CMS with the generated content and styling.",
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER", "ADMIN"] },
    },
    {
      name: "hubspot_load",
      description: "Load ICP contacts into HubSpot, create companies and deals",
      category: "CRM" as const,
      tools: ["hubspot.createContact", "hubspot.createCompany", "hubspot.createDeal", "apollo.createContact"],
      promptTemplate: "Load ICP contacts into HubSpot, creating companies and deals as needed.",
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
    },
    {
      name: "sequence_copy",
      description: "Generate personalized outreach sequences and enroll contacts",
      category: "OUTREACH" as const,
      tools: ["hubspot.enrollInSequence", "claude-code.generateAsset", "google.createDoc"],
      promptTemplate: "Generate personalized outreach sequences and enroll contacts.",
      approvalDefault: { type: "COLLABORATIVE", approverRoles: ["OWNER"] },
    },
    {
      name: "campaign_launch",
      description: "Final pre-launch checklist and campaign activation",
      category: "OUTREACH" as const,
      tools: ["hubspot.enrollInSequence", "slack.postMessage", "asana.createTask"],
      promptTemplate: "Execute the final pre-launch checklist and activate the campaign.",
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER", "ADMIN"] },
    },
    {
      name: "monitoring",
      description: "Monitor campaign metrics, track engagement, and alert on threshold breaches",
      category: "MONITORING" as const,
      tools: ["hubspot.getEngagementMetrics", "google-analytics.getPageMetrics", "google-analytics.getCampaignMetrics", "slack.postMessage"],
      promptTemplate: "Monitor campaign metrics, track engagement, and alert on threshold breaches.",
      monitoringConfig: "daily_metrics_check",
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
    "asset_creation",
    "landing_page_deploy",
    "hubspot_load",
    "sequence_copy",
    "campaign_launch",
    "monitoring",
  ];

  // Non-linear reject transitions
  const rejectMap: Record<string, string> = {
    landing_page_deploy: "asset_creation",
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
    data: { stageDefinitions: resolvedStages as unknown as Record<string, unknown>[] },
  });

  console.log(`Seed complete: ${Object.keys(skills).length} skills, 1 workflow template with ${stageNames.length} stages`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
