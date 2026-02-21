import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { CredentialStore } from "./credential-store";

function createMockPrisma() {
  return {
    integrationCredential: {
      upsert: vi.fn().mockResolvedValue({}),
      findUnique: vi.fn().mockResolvedValue(null),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      update: vi.fn().mockResolvedValue({}),
    },
  };
}

type MockPrisma = ReturnType<typeof createMockPrisma>;

const VALID_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("CredentialStore", () => {
  let store: CredentialStore;
  let mockPrisma: MockPrisma;
  const originalEnv = process.env.CREDENTIAL_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.CREDENTIAL_ENCRYPTION_KEY = VALID_KEY;
    mockPrisma = createMockPrisma();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    store = new CredentialStore(mockPrisma as any);
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.CREDENTIAL_ENCRYPTION_KEY = originalEnv;
    } else {
      delete process.env.CREDENTIAL_ENCRYPTION_KEY;
    }
  });

  describe("constructor", () => {
    it("throws if CREDENTIAL_ENCRYPTION_KEY is not set", () => {
      delete process.env.CREDENTIAL_ENCRYPTION_KEY;
      expect(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        () => new CredentialStore(mockPrisma as any)
      ).toThrow("CREDENTIAL_ENCRYPTION_KEY must be a 64-character hex string");
    });

    it("throws if CREDENTIAL_ENCRYPTION_KEY is wrong length", () => {
      process.env.CREDENTIAL_ENCRYPTION_KEY = "abcdef1234"; // too short
      expect(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        () => new CredentialStore(mockPrisma as any)
      ).toThrow("CREDENTIAL_ENCRYPTION_KEY must be a 64-character hex string");
    });

    it("accepts a valid 64-char hex key", () => {
      process.env.CREDENTIAL_ENCRYPTION_KEY = VALID_KEY;
      expect(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        () => new CredentialStore(mockPrisma as any)
      ).not.toThrow();
    });
  });

  describe("store", () => {
    it("calls upsert with encrypted data", async () => {
      const creds = { apiKey: "sk-12345", secret: "my-secret" };
      await store.store("user_1", "slack", creds);

      expect(mockPrisma.integrationCredential.upsert).toHaveBeenCalledTimes(1);
      const call = mockPrisma.integrationCredential.upsert.mock.calls[0][0];
      expect(call.where).toEqual({
        userId_integration: { userId: "user_1", integration: "slack" },
      });
      expect(call.create.userId).toBe("user_1");
      expect(call.create.integration).toBe("slack");
      expect(call.create.status).toBe("NOT_CONFIGURED");
      expect(typeof call.create.encryptedCreds).toBe("string");
    });

    it("updates existing record via upsert", async () => {
      const creds = { apiKey: "new-key" };
      await store.store("user_1", "slack", creds);

      const call = mockPrisma.integrationCredential.upsert.mock.calls[0][0];
      expect(call.update.status).toBe("NOT_CONFIGURED");
      expect(typeof call.update.encryptedCreds).toBe("string");
    });
  });

  describe("retrieve", () => {
    it("returns decrypted credentials", async () => {
      const creds = { apiKey: "sk-12345", secret: "my-secret" };

      // Store to capture the encrypted value
      await store.store("user_1", "slack", creds);
      const encryptedCreds =
        mockPrisma.integrationCredential.upsert.mock.calls[0][0].create
          .encryptedCreds;

      // Mock findUnique to return the encrypted record
      mockPrisma.integrationCredential.findUnique.mockResolvedValue({
        id: "cred_1",
        userId: "user_1",
        integration: "slack",
        encryptedCreds,
        status: "CONNECTED",
        lastCheckedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const retrieved = await store.retrieve("user_1", "slack");
      expect(retrieved).toEqual(creds);
    });

    it("throws when findUnique returns null", async () => {
      mockPrisma.integrationCredential.findUnique.mockResolvedValue(null);

      await expect(store.retrieve("user_1", "nonexistent")).rejects.toThrow(
        'No credentials found for user "user_1" integration "nonexistent"'
      );
    });
  });

  describe("delete", () => {
    it("calls deleteMany (not delete)", async () => {
      await store.delete("user_1", "slack");

      expect(
        mockPrisma.integrationCredential.deleteMany
      ).toHaveBeenCalledTimes(1);
      expect(
        mockPrisma.integrationCredential.deleteMany
      ).toHaveBeenCalledWith({
        where: { userId: "user_1", integration: "slack" },
      });
    });

    it("does not throw on missing records", async () => {
      mockPrisma.integrationCredential.deleteMany.mockResolvedValue({
        count: 0,
      });

      await expect(
        store.delete("user_1", "nonexistent")
      ).resolves.toBeUndefined();
    });
  });

  describe("updateStatus", () => {
    it("calls update with status and lastCheckedAt", async () => {
      const beforeCall = new Date();
      await store.updateStatus("user_1", "slack", "FAILED");

      expect(mockPrisma.integrationCredential.update).toHaveBeenCalledTimes(1);
      const call = mockPrisma.integrationCredential.update.mock.calls[0][0];
      expect(call.where).toEqual({
        userId_integration: { userId: "user_1", integration: "slack" },
      });
      expect(call.data.status).toBe("FAILED");
      expect(call.data.lastCheckedAt).toBeInstanceOf(Date);
      expect(call.data.lastCheckedAt.getTime()).toBeGreaterThanOrEqual(
        beforeCall.getTime()
      );
    });
  });

  describe("encryption", () => {
    it("encrypted data passed to Prisma does not contain plaintext", async () => {
      const creds = { apiKey: "super-secret-key" };
      await store.store("user_1", "slack", creds);

      const encryptedCreds =
        mockPrisma.integrationCredential.upsert.mock.calls[0][0].create
          .encryptedCreds;

      expect(encryptedCreds).not.toContain("super-secret-key");
      expect(encryptedCreds).not.toContain("apiKey");
    });

    it("same credentials produce different ciphertext (unique IV)", async () => {
      const creds = { apiKey: "same-key" };

      await store.store("user_1", "slack", creds);
      const encrypted1 =
        mockPrisma.integrationCredential.upsert.mock.calls[0][0].create
          .encryptedCreds;

      await store.store("user_1", "slack", creds);
      const encrypted2 =
        mockPrisma.integrationCredential.upsert.mock.calls[1][0].create
          .encryptedCreds;

      expect(encrypted1).not.toBe(encrypted2);
    });
  });
});
