import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/auth";
import { prisma } from "@/server/db/client";
import { CreateSkillSchema, SkillCategorySchema } from "@/lib/validation";
import { createDefaultRegistry } from "@/server/integrations/registry-setup";

const MAX_SKILLS = 100;

function validateToolsAgainstRegistry(tools: string[]): string[] {
  const registry = createDefaultRegistry();
  const adapterNames = registry.listAvailable();
  const invalid: string[] = [];
  for (const tool of tools) {
    const dotIndex = tool.indexOf(".");
    const adapterName = tool.substring(0, dotIndex);
    const methodName = tool.substring(dotIndex + 1);
    if (!adapterNames.includes(adapterName)) {
      invalid.push(tool);
      continue;
    }
    const adapter = registry.getAdapter(adapterName);
    const adapterTools = adapter.getAvailableTools();
    if (!adapterTools.some((t) => t.name === methodName)) {
      invalid.push(tool);
    }
  }
  return invalid;
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireAuth();
    const isAdmin = session.user.role === "ADMIN";

    const categoryParam = request.nextUrl.searchParams.get("category");
    const where: Record<string, unknown> = { archived: false };
    if (categoryParam) {
      const parsed = SkillCategorySchema.safeParse(categoryParam);
      if (parsed.success) {
        where.category = parsed.data;
      }
    }

    const select: Record<string, boolean> = {
      id: true,
      name: true,
      description: true,
      category: true,
      tools: true,
      monitoringConfig: true,
      approvalDefault: true,
      estimatedDurationMinutes: true,
      archived: true,
      createdById: true,
      createdAt: true,
      updatedAt: true,
    };
    if (isAdmin) {
      select.promptTemplate = true;
    }

    const [data, total] = await Promise.all([
      prisma.skill.findMany({ where, select, orderBy: { createdAt: "desc" } }),
      prisma.skill.count({ where }),
    ]);

    return NextResponse.json({ data, total });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireRole("ADMIN");
    const body = await request.json();
    const parsed = CreateSkillSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const skillCount = await prisma.skill.count({ where: { archived: false } });
    if (skillCount >= MAX_SKILLS) {
      return NextResponse.json(
        { error: `Maximum of ${MAX_SKILLS} skills reached. Archive unused skills first.` },
        { status: 409 },
      );
    }

    const invalidTools = validateToolsAgainstRegistry(parsed.data.tools);
    if (invalidTools.length > 0) {
      return NextResponse.json(
        { error: "Invalid tool references", invalidTools },
        { status: 400 },
      );
    }

    const skill = await prisma.skill.create({
      data: {
        ...parsed.data,
        createdById: session.user.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorType: "USER",
        actorId: session.user.id,
        action: "SKILL_CREATED",
        resourceType: "Skill",
        resourceId: skill.id,
        details: { name: skill.name, tools: skill.tools },
        outcome: "SUCCESS",
      },
    });

    return NextResponse.json(skill, { status: 201 });
  } catch (error) {
    if (error instanceof Error && "status" in error) {
      return NextResponse.json({ error: error.message }, { status: (error as { status: number }).status });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
