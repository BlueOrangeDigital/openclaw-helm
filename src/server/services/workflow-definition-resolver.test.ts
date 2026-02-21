import { describe, it, expect, vi } from "vitest";
import { WorkflowDefinitionResolver } from "./workflow-definition-resolver";
import type { PrismaClient } from "@prisma/client";

function createMockPrisma(workflowSkills: unknown[] = []) {
  return {
    workflowSkill: {
      findMany: vi.fn().mockResolvedValue(workflowSkills),
    },
  } as unknown as PrismaClient;
}

function makeSkill(overrides: Record<string, unknown> = {}) {
  return {
    id: "skill_1",
    name: "research",
    description: "Research phase",
    tools: ["web-research.search"],
    promptTemplate: "You are a research agent",
    monitoringConfig: null,
    approvalDefault: null,
    ...overrides,
  };
}

function makeWorkflowSkill(overrides: Record<string, unknown> = {}) {
  return {
    id: "ws_1",
    workflowTemplateId: "wt_1",
    skillId: "skill_1",
    position: 0,
    approvalOverride: null,
    rejectToSkillId: null,
    skill: makeSkill(),
    rejectToSkill: null,
    ...overrides,
  };
}

describe("WorkflowDefinitionResolver", () => {
  it("resolves a single skill to a StageDefinition", async () => {
    const ws = makeWorkflowSkill();
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages).toHaveLength(1);
    expect(stages[0]).toEqual({
      name: "research",
      description: "Research phase",
      tools: ["web-research.search"],
      promptTemplate: "You are a research agent",
      transitions: { onComplete: null, onReject: "research" },
    });
  });

  it("resolves multiple skills with correct transitions", async () => {
    const skill1 = makeSkill({ id: "s1", name: "research", description: "Research" });
    const skill2 = makeSkill({ id: "s2", name: "review", description: "Review" });
    const skill3 = makeSkill({ id: "s3", name: "publish", description: "Publish" });

    const workflowSkills = [
      makeWorkflowSkill({ position: 0, skillId: "s1", skill: skill1 }),
      makeWorkflowSkill({ position: 1, skillId: "s2", skill: skill2 }),
      makeWorkflowSkill({ position: 2, skillId: "s3", skill: skill3 }),
    ];
    const prisma = createMockPrisma(workflowSkills);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages).toHaveLength(3);
    expect(stages[0].transitions).toEqual({ onComplete: "review", onReject: "research" });
    expect(stages[1].transitions).toEqual({ onComplete: "publish", onReject: "review" });
    expect(stages[2].transitions).toEqual({ onComplete: null, onReject: "publish" });
  });

  it("uses approvalOverride when present", async () => {
    const skill = makeSkill({
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
    });
    const ws = makeWorkflowSkill({
      skill,
      approvalOverride: { type: "COLLABORATIVE", approverRoles: ["ADMIN"] },
    });
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[0].approvalGate).toEqual({
      type: "COLLABORATIVE",
      approverRoles: ["ADMIN"],
    });
  });

  it("falls back to skill approvalDefault when no override", async () => {
    const skill = makeSkill({
      approvalDefault: { type: "BINARY", approverRoles: ["OWNER"] },
    });
    const ws = makeWorkflowSkill({ skill, approvalOverride: null });
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[0].approvalGate).toEqual({
      type: "BINARY",
      approverRoles: ["OWNER"],
    });
  });

  it("omits approvalGate when neither override nor default", async () => {
    const ws = makeWorkflowSkill();
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[0].approvalGate).toBeUndefined();
  });

  it("uses rejectToSkillId to set onReject transition", async () => {
    const skill1 = makeSkill({ id: "s1", name: "create" });
    const skill2 = makeSkill({ id: "s2", name: "deploy" });

    const workflowSkills = [
      makeWorkflowSkill({ position: 0, skillId: "s1", skill: skill1 }),
      makeWorkflowSkill({
        position: 1,
        skillId: "s2",
        skill: skill2,
        rejectToSkillId: "s1",
        rejectToSkill: skill1,
      }),
    ];
    const prisma = createMockPrisma(workflowSkills);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[1].transitions.onReject).toBe("create");
  });

  it("includes monitoringHook from skill monitoringConfig", async () => {
    const skill = makeSkill({ monitoringConfig: "daily_metrics_check" });
    const ws = makeWorkflowSkill({ skill });
    const prisma = createMockPrisma([ws]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages[0].monitoringHook).toBe("daily_metrics_check");
  });

  it("returns empty array for workflow with no skills", async () => {
    const prisma = createMockPrisma([]);
    const resolver = new WorkflowDefinitionResolver(prisma);

    const stages = await resolver.resolve("wt_1");

    expect(stages).toEqual([]);
  });
});
