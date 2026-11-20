/**
 * Restore an encrypted GIR backup archive.
 *
 * Usage: GIR_BACKUP_KEY=<base64:32bytes> node scripts/restore.mjs <archive.girbackup> [dataDir] [--confirm]
 * Defaults: dataDir=./data. Refuses to overwrite without --confirm.
 * Only files present in the archive are written; nested audio paths are preserved.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { loadBackupKey, openBackup, safeRelativePath } from "./lib/backup-crypto.mjs";

const args = process.argv.slice(2).filter((value) => !value.startsWith("--"));
const ARCHIVE = args[0];
const DATA_DIR = resolve(args[1] || "./data");
const CONFIRM = process.argv.includes("--confirm");

if (!ARCHIVE) {
  console.error("Usage: node scripts/restore.mjs <archive.girbackup> [dataDir] [--confirm]");
  process.exit(1);
}

const key = loadBackupKey();
const payload = openBackup(readFileSync(ARCHIVE, "utf8"), key);
if (!Array.isArray(payload.files)) throw new Error("Backup payload is invalid.");

// Validate every path before any write, even in dry-run mode.
const entries = payload.files.map((file) => ({
  path: safeRelativePath(file.path),
  content: Buffer.from(String(file.content), "base64"),
}));

if (!CONFIRM) {
  console.error("Refusing to restore without --confirm.");
  console.error(`Would restore ${entries.length} files from ${ARCHIVE} into ${DATA_DIR}`);
  process.exit(1);
}

const audioDir = join(DATA_DIR, "audio");
rmSync(audioDir, { recursive: true, force: true });
for (const entry of entries) {
  const destination = join(DATA_DIR, entry.path);
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, entry.content, { mode: 0o600 });
}

console.log(`Restored ${entries.length} files into ${DATA_DIR}`);
console.log(`Backup created at: ${payload.createdAt ?? "unknown"}`);
