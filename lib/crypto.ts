import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

// Encryption for third-party secrets stored in the database (Companion OAuth tokens),
// plus hashing and constant-time comparison for bearer tokens. Server-only.

const ALGORITHM = "aes-256-gcm";
const VERSION = "v2";

function encryptionKey(variable = "COMPANION_ENCRYPTION_KEY"): Buffer {
  const raw = process.env[variable];
  if (!raw) throw new Error(`${variable} is not set on the server.`);
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error(`${variable} must be 32 bytes, base64-encoded.`);
  return key;
}

export function isEncryptionConfigured(): boolean {
  try {
    encryptionKey();
    return true;
  } catch {
    return false;
  }
}

/**
 * Encrypts a secret as `v2.<iv>.<tag>.<ciphertext>` (base64url parts). `context` names what the secret
 * belongs to, so one copied to another row can't be decrypted.
 */
export function encryptSecret(plaintext: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

/** To rotate the key: move the old one to COMPANION_ENCRYPTION_KEY_PREVIOUS, then set the new one. */
export function decryptSecret(payload: string, context: string): string {
  try {
    return decryptWithKey(payload, context, encryptionKey());
  } catch (err) {
    if (!process.env.COMPANION_ENCRYPTION_KEY_PREVIOUS) throw err;
    return decryptWithKey(payload, context, encryptionKey("COMPANION_ENCRYPTION_KEY_PREVIOUS"));
  }
}

function decryptWithKey(payload: string, context: string, key: Buffer): string {
  const [version, iv, tag, data] = payload.split(".");
  if (version !== VERSION || !iv || !tag || !data) throw new Error("Stored secret has an unknown format.");
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** Constant-time string comparison (compares SHA-256 digests so lengths always match). */
export function safeEqual(a: string, b: string): boolean {
  const da = createHash("sha256").update(a, "utf8").digest();
  const db = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(da, db);
}
