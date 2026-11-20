/**
 * Shared AES-256-GCM envelope for encrypted GIR backups.
 * The encryption key is supplied only through GIR_BACKUP_KEY (base64, 32 bytes).
 * It is never printed, logged or written into the backup.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";

export const BACKUP_FORMAT = "gir-backup-v2";

export function loadBackupKey(env = process.env) {
  const raw = env.GIR_BACKUP_KEY?.trim() ?? "";
  if (!raw) {
    throw new Error("GIR_BACKUP_KEY is required. Generate 32 random bytes as base64 and keep it in your secret manager.");
  }
  let key;
  try {
    key = Buffer.from(raw, "base64");
  } catch {
    throw new Error("GIR_BACKUP_KEY must be valid base64.");
  }
  if (key.length !== 32) {
    throw new Error("GIR_BACKUP_KEY must decode to exactly 32 bytes.");
  }
  return key;
}

export function sealBackup(payload, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(BACKUP_FORMAT, "utf8"));
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const ciphertext = Buffer.concat([cipher.update(gzipSync(plaintext)), cipher.final()]);
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      algorithm: "aes-256-gcm",
      createdAt: payload.createdAt,
      iv: iv.toString("base64"),
      authTag: cipher.getAuthTag().toString("base64"),
      data: ciphertext.toString("base64"),
    },
    null,
    2,
  );
}

export function openBackup(text, key) {
  const envelope = JSON.parse(text);
  if (envelope.format !== BACKUP_FORMAT || envelope.algorithm !== "aes-256-gcm") {
    throw new Error("Unsupported backup format.");
  }
  const iv = Buffer.from(String(envelope.iv), "base64");
  const authTag = Buffer.from(String(envelope.authTag), "base64");
  if (iv.length !== 12 || authTag.length !== 16) {
    throw new Error("Backup envelope is invalid.");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(BACKUP_FORMAT, "utf8"));
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(String(envelope.data), "base64")),
    decipher.final(),
  ]);
  return JSON.parse(gunzipSync(plaintext).toString("utf8"));
}

export function safeRelativePath(value) {
  const path = String(value).replace(/\\/g, "/");
  if (!path || path.startsWith("/") || /^[a-zA-Z]:/.test(path) || path.split("/").includes("..")) {
    throw new Error(`Unsafe backup path: ${path}`);
  }
  return path;
}
