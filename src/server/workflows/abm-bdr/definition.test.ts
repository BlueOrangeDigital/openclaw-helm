import { describe, it, expect } from "vitest";
import { ABM_BDR_WORKFLOW } from "./definition";

describe("ABM_BDR_WORKFLOW", () => {
  it("has exactly 8 stages", () => {
    expect(ABM_BDR_WORKFLOW.stages).toHaveLength(8);
  });

  it("all stage names are unique", () => {
    const names = ABM_BDR_WORKFLOW.stages.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("all transitions reference valid stage names or null", () => {
    const validNames = new Set(ABM_BDR_WORKFLOW.stages.map((s) => s.name));
    for (const stage of ABM_BDR_WORKFLOW.stages) {
      const { onComplete, onReject } = stage.transitions;
      if (onComplete !== null) {
        expect(validNames).toContain(onComplete);
      }
      if (onReject !== undefined) {
        expect(validNames).toContain(onReject);
      }
    }
  });

  it("first stage is campaign_strategy", () => {
    expect(ABM_BDR_WORKFLOW.stages[0].name).toBe("campaign_strategy");
  });

  it("last stage (monitoring) has onComplete: null (terminal)", () => {
    const lastStage = ABM_BDR_WORKFLOW.stages[ABM_BDR_WORKFLOW.stages.length - 1];
    expect(lastStage.name).toBe("monitoring");
    expect(lastStage.transitions.onComplete).toBeNull();
  });

  it("each stage has at least one tool", () => {
    for (const stage of ABM_BDR_WORKFLOW.stages) {
      expect(stage.tools.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("approval gates are configured on all stages except monitoring", () => {
    for (const stage of ABM_BDR_WORKFLOW.stages) {
      if (stage.name === "monitoring") {
        expect(stage.approvalGate).toBeUndefined();
      } else {
        expect(stage.approvalGate).toBeDefined();
        expect(stage.approvalGate!.type).toMatch(/^(BINARY|SELECTION|COLLABORATIVE)$/);
        expect(stage.approvalGate!.approverRoles.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("stages that reject loop back to a valid stage", () => {
    const validNames = new Set(ABM_BDR_WORKFLOW.stages.map((s) => s.name));
    for (const stage of ABM_BDR_WORKFLOW.stages) {
      if (stage.transitions.onReject !== undefined) {
        expect(validNames).toContain(stage.transitions.onReject);
      }
    }
  });

  it("has correct workflow metadata", () => {
    expect(ABM_BDR_WORKFLOW.name).toBe("ABM BDR Campaign");
    expect(ABM_BDR_WORKFLOW.version).toBe(1);
    expect(ABM_BDR_WORKFLOW.description).toBeTruthy();
  });
});
