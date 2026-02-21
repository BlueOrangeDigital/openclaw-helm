import { PrismaClient } from "@prisma/client";
import { ABM_BDR_WORKFLOW } from "../src/server/workflows/abm-bdr/definition";

const prisma = new PrismaClient();

async function main() {
  // Create or find a system user for seeding
  const systemUser = await prisma.user.upsert({
    where: { email: "system@blueorangedigital.com" },
    update: {},
    create: {
      email: "system@blueorangedigital.com",
      name: "System",
      role: "ADMIN",
    },
  });

  // Upsert the ABM BDR workflow template
  await prisma.workflowTemplate.upsert({
    where: {
      name_version: { name: ABM_BDR_WORKFLOW.name, version: ABM_BDR_WORKFLOW.version },
    },
    update: {
      description: ABM_BDR_WORKFLOW.description,
      stageDefinitions: JSON.parse(JSON.stringify(ABM_BDR_WORKFLOW.stages)),
    },
    create: {
      name: ABM_BDR_WORKFLOW.name,
      description: ABM_BDR_WORKFLOW.description,
      version: ABM_BDR_WORKFLOW.version,
      stageDefinitions: JSON.parse(JSON.stringify(ABM_BDR_WORKFLOW.stages)),
      createdById: systemUser.id,
    },
  });

  console.log("Seed complete: ABM BDR workflow template created");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
