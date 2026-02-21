import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { CredentialStore } from "./credential-store";

describe("CredentialStore", () => {
  let store: CredentialStore;
  const originalEnv = process.env.CREDENTIAL_ENCRYPTION_KEY;

  beforeEach(() => {
    // Use a fixed 32-byte hex key for testing
    process.env.CREDENTIAL_ENCRYPTION_KEY =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    store = new CredentialStore();
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.CREDENTIAL_ENCRYPTION_KEY = originalEnv;
    } else {
      delete process.env.CREDENTIAL_ENCRYPTION_KEY;
    }
  });

  describe("store and retrieve", () => {
    it("stores and retrieves credentials for a user/integration pair", async () => {
      const creds = { apiKey: "sk-12345", secret: "my-secret" };
      await store.store("user_1", "slack", creds);
      const retrieved = await store.retrieve("user_1", "slack");
      expect(retrieved).toEqual(creds);
    });

    it("returns different credentials for different users", async () => {
      await store.store("user_1", "slack", { apiKey: "key-1" });
      await store.store("user_2", "slack", { apiKey: "key-2" });

      const creds1 = await store.retrieve("user_1", "slack");
      const creds2 = await store.retrieve("user_2", "slack");

      expect(creds1).toEqual({ apiKey: "key-1" });
      expect(creds2).toEqual({ apiKey: "key-2" });
    });

    it("returns different credentials for different integrations", async () => {
      await store.store("user_1", "slack", { apiKey: "slack-key" });
      await store.store("user_1", "hubspot", { apiKey: "hubspot-key" });

      const slackCreds = await store.retrieve("user_1", "slack");
      const hubspotCreds = await store.retrieve("user_1", "hubspot");

      expect(slackCreds).toEqual({ apiKey: "slack-key" });
      expect(hubspotCreds).toEqual({ apiKey: "hubspot-key" });
    });

    it("overwrites existing credentials on re-store", async () => {
      await store.store("user_1", "slack", { apiKey: "old-key" });
      await store.store("user_1", "slack", { apiKey: "new-key" });

      const retrieved = await store.retrieve("user_1", "slack");
      expect(retrieved).toEqual({ apiKey: "new-key" });
    });

    it("throws when retrieving non-existent credentials", async () => {
      await expect(
        store.retrieve("user_1", "nonexistent")
      ).rejects.toThrow('No credentials found for user "user_1" integration "nonexistent"');
    });
  });

  describe("delete", () => {
    it("removes stored credentials", async () => {
      await store.store("user_1", "slack", { apiKey: "key" });
      await store.delete("user_1", "slack");

      await expect(store.retrieve("user_1", "slack")).rejects.toThrow(
        "No credentials found"
      );
    });

    it("does not throw when deleting non-existent credentials", async () => {
      await expect(
        store.delete("user_1", "nonexistent")
      ).resolves.toBeUndefined();
    });
  });

  describe("encryption", () => {
    it("stores data in encrypted form (not plaintext)", async () => {
      const creds = { apiKey: "super-secret-key" };
      await store.store("user_1", "slack", creds);

      // Access internal storage to verify encryption
      const rawData = store.getRawStorage("user_1", "slack");
      expect(rawData).toBeDefined();
      // The raw stored string should not contain the plaintext key
      expect(rawData).not.toContain("super-secret-key");
    });

    it("uses different ciphertext for same data stored twice (unique IV)", async () => {
      const creds = { apiKey: "same-key" };
      await store.store("user_1", "slack", creds);
      const raw1 = store.getRawStorage("user_1", "slack");

      await store.store("user_1", "slack", creds);
      const raw2 = store.getRawStorage("user_1", "slack");

      // Different IVs should produce different ciphertext
      expect(raw1).not.toBe(raw2);
    });
  });

  describe("default encryption key", () => {
    it("uses a default dev key when env var is not set", async () => {
      delete process.env.CREDENTIAL_ENCRYPTION_KEY;
      const devStore = new CredentialStore();

      await devStore.store("user_1", "slack", { apiKey: "test" });
      const retrieved = await devStore.retrieve("user_1", "slack");
      expect(retrieved).toEqual({ apiKey: "test" });
    });
  });
});
