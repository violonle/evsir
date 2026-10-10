import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { config } from "../config.ts";

export interface EncryptedModelKey {
  ciphertext: string;
  iv: string;
  tag: string;
  hint: string;
}

export interface EncryptedProviderSecret {
  ciphertext: string;
  iv: string;
  tag: string;
  hint: string;
}

function encryptionKey(): Buffer {
  const value = config.modelCatalogEncryptionKey ?? process.env.MODEL_CATALOG_ENCRYPTION_KEY ?? null;
  if (!value || !/^[0-9a-f]{64}$/i.test(value)) {
    throw new Error("MODEL_CATALOG_ENCRYPTION_KEY must be configured as 32 random bytes encoded in hex");
  }
  return Buffer.from(value, "hex");
}

export function encryptModelKey(value: string): EncryptedModelKey {
  const apiKey = value.trim();
  if (!apiKey) throw new Error("API Key is required");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64url"),
    iv: iv.toString("base64url"),
    tag: cipher.getAuthTag().toString("base64url"),
    hint: apiKey.slice(-4),
  };
}

export function decryptModelKey(value: { ciphertext: string; iv: string; tag: string }): string {
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(value.iv, "base64url"));
    decipher.setAuthTag(Buffer.from(value.tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(value.ciphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("Unable to decrypt the provider API key; verify MODEL_CATALOG_ENCRYPTION_KEY");
  }
}

/** Encrypt other provider credentials with the same master key and a purpose-bound AES-GCM tag. */
export function encryptProviderSecret(value: string, purpose: string): EncryptedProviderSecret {
  const secret = value.trim();
  if (!secret) throw new Error("Credential is required");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`evsir2:${purpose}`, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64url"),
    iv: iv.toString("base64url"),
    tag: cipher.getAuthTag().toString("base64url"),
    hint: secret.slice(-4),
  };
}

export function decryptProviderSecret(value: { ciphertext: string; iv: string; tag: string }, purpose: string): string {
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(value.iv, "base64url"));
    decipher.setAAD(Buffer.from(`evsir2:${purpose}`, "utf8"));
    decipher.setAuthTag(Buffer.from(value.tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(value.ciphertext, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("Unable to decrypt provider credentials; verify MODEL_CATALOG_ENCRYPTION_KEY");
  }
}
