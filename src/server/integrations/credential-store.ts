import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

// Default dev-only key (32 bytes hex-encoded = 64 hex chars)
const DEFAULT_DEV_KEY =
  "deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";

export class CredentialStore {
  private storage = new Map<string, string>();
  private encryptionKey: Buffer;

  constructor() {
    const keyHex =
      process.env.CREDENTIAL_ENCRYPTION_KEY ?? DEFAULT_DEV_KEY;
    this.encryptionKey = Buffer.from(keyHex, "hex");
  }

  /**
   * Encrypts and stores credentials for a user/integration pair.
   */
  async store(
    userId: string,
    integration: string,
    credentials: Record<string, string>
  ): Promise<void> {
    const plaintext = JSON.stringify(credentials);
    const encrypted = this.encrypt(plaintext);
    this.storage.set(this.key(userId, integration), encrypted);
  }

  /**
   * Decrypts and returns credentials for a user/integration pair.
   * Throws if not found.
   */
  async retrieve(
    userId: string,
    integration: string
  ): Promise<Record<string, string>> {
    const encrypted = this.storage.get(this.key(userId, integration));
    if (!encrypted) {
      throw new Error(
        `No credentials found for user "${userId}" integration "${integration}"`
      );
    }
    const plaintext = this.decrypt(encrypted);
    return JSON.parse(plaintext);
  }

  /**
   * Removes credentials for a user/integration pair.
   */
  async delete(userId: string, integration: string): Promise<void> {
    this.storage.delete(this.key(userId, integration));
  }

  /**
   * Returns the raw encrypted storage value (for testing encryption).
   */
  getRawStorage(userId: string, integration: string): string | undefined {
    return this.storage.get(this.key(userId, integration));
  }

  private key(userId: string, integration: string): string {
    return `${userId}:${integration}`;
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
