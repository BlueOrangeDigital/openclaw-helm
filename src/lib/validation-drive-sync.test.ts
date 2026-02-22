import { describe, it, expect } from "vitest";
import {
  CreateSyncConfigSchema,
  UpdateSyncConfigSchema,
} from "./validation";

describe("CreateSyncConfigSchema", () => {
  it("accepts valid input with defaults", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "persona_1",
      driveFolderId: "folder_abc123",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.syncIntervalMin).toBe(360);
    }
  });

  it("accepts optional fields", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "p1",
      driveFolderId: "f1",
      driveFolderName: "My Folder",
      syncIntervalMin: 120,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.driveFolderName).toBe("My Folder");
      expect(result.data.syncIntervalMin).toBe(120);
    }
  });

  it("rejects empty personaId", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "",
      driveFolderId: "f1",
    });
    expect(result.success).toBe(false);
  });

  it("rejects empty driveFolderId", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "p1",
      driveFolderId: "",
    });
    expect(result.success).toBe(false);
  });

  it("rejects syncIntervalMin below 60", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "p1",
      driveFolderId: "f1",
      syncIntervalMin: 30,
    });
    expect(result.success).toBe(false);
  });

  it("rejects syncIntervalMin above 10080", () => {
    const result = CreateSyncConfigSchema.safeParse({
      personaId: "p1",
      driveFolderId: "f1",
      syncIntervalMin: 20000,
    });
    expect(result.success).toBe(false);
  });
});

describe("UpdateSyncConfigSchema", () => {
  it("accepts partial update with enabled only", () => {
    const result = UpdateSyncConfigSchema.safeParse({ enabled: false });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.enabled).toBe(false);
    }
  });

  it("accepts partial update with syncIntervalMin only", () => {
    const result = UpdateSyncConfigSchema.safeParse({ syncIntervalMin: 720 });
    expect(result.success).toBe(true);
  });

  it("rejects syncIntervalMin below 60", () => {
    const result = UpdateSyncConfigSchema.safeParse({ syncIntervalMin: 10 });
    expect(result.success).toBe(false);
  });

  it("accepts empty object", () => {
    const result = UpdateSyncConfigSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});
