import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import type { PrismaClient, IntegrationStatus } from "@prisma/client";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

export class CredentialStore {
  private encryptionKey: Buffer;
  private prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;

    const keyHex = process.env.CREDENTIAL_ENCRYPTION_KEY;
    if (!keyHex || !/^[0-9a-fA-F]{64}$/.test(keyHex)) {
      throw new Error(
        "CREDENTIAL_ENCRYPTION_KEY must be a 64-character hex string (32 bytes). " +
          "Generate one with: openssl rand -hex 32"
      );
    }
    this.encryptionKey = Buffer.from(keyHex, "hex");
  }

  /**
   * Encrypts and stores credentials for a user/integration pair.
   * Uses upsert to insert or update existing records.
   */
  async store(
    userId: string,
    integration: string,
    credentials: Record<string, string>
  ): Promise<void> {
    const plaintext = JSON.stringify(credentials);
    const encrypted = this.encrypt(plaintext);

    await this.prisma.integrationCredential.upsert({
      where: {
        userId_integration: { userId, integration },
      },
      update: {
        encryptedCreds: encrypted,
        status: "NOT_CONFIGURED",
      },
      create: {
        userId,
        integration,
        encryptedCreds: encrypted,
        status: "NOT_CONFIGURED",
      },
    });
  }

  /**
   * Decrypts and returns credentials for a user/integration pair.
   * Throws if not found.
   */
  async retrieve(
    userId: string,
    integration: string
  ): Promise<Record<string, string>> {
    const record = await this.prisma.integrationCredential.findUnique({
      where: {
        userId_integration: { userId, integration },
      },
    });

    if (!record) {
      throw new Error(
        `No credentials found for user "${userId}" integration "${integration}"`
      );
    }

    const plaintext = this.decrypt(record.encryptedCreds);
    return JSON.parse(plaintext);
  }

  /**
   * Removes credentials for a user/integration pair.
   * Uses deleteMany so it does NOT throw on missing records.
   */
  async delete(userId: string, integration: string): Promise<void> {
    await this.prisma.integrationCredential.deleteMany({
      where: { userId, integration },
    });
  }

  /**
   * Updates the status of an integration credential.
   */
  async updateStatus(
    userId: string,
    integration: string,
    status: IntegrationStatus
  ): Promise<void> {
    await this.prisma.integrationCredential.update({
      where: {
        userId_integration: { userId, integration },
      },
      data: {
        status,
        lastCheckedAt: new Date(),
      },
    });
  }

  private encrypt(plaintext: string): string {
    const iv = randomBytes(IV_LENGTH);
    const cipher = createCipheriv(ALGORITHM, this.encryptionKey, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });

    const encrypted = Buffer.concat([
      cipher.update(plaintext, "utf8"),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    // Format: base64(iv + authTag + ciphertext)
    return Buffer.concat([iv, authTag, encrypted]).toString("base64");
  }

  private decrypt(data: string): string {
    const buf = Buffer.from(data, "base64");
    const iv = buf.subarray(0, IV_LENGTH);
    const authTag = buf.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const ciphertext = buf.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

    const decipher = createDecipheriv(ALGORITHM, this.encryptionKey, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  }
}
