/**
 * Propagates account deletion into an existing encrypted backup archive.
 * Removes the user row (cascades) and all of that user's audio from the archive.
 *
 * Usage: GIR_BACKUP_KEY=<key> node scripts/purge-user-from-backups.mjs <archive.girbackup> <userId> [--confirm]
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { loadBackupKey, openBackup, safeRelativePath, sealBackup } from "./lib/backup-crypto.mjs";

const args = process.argv.slice(2).filter((value) => !value.startsWith("--"));
const ARCHIVE = args[0];
const USER_ID = args[1];
const CONFIRM = process.argv.includes("--confirm");

if (!ARCHIVE || !USER_ID) {
  console.error("Usage: node scripts/purge-user-from-backups.mjs <archive.girbackup> <userId> [--confirm]");
  process.exit(1);
}
if (!CONFIRM) {
  console.error("Refusing to modify a backup without --confirm.");
  console.error(`Would purge user data from ${ARCHIVE}`);
  process.exit(1);
}

const key = loadBackupKey();
const payload = openBackup(readFileSync(ARCHIVE, "utf8"), key);
if (!Array.isArray(payload.files)) throw new Error("Backup payload is invalid.");

const tempDir = join(tmpdir(), `gir-purge-${randomUUID()}`);
try {
  mkdirSync(tempDir, { recursive: true });
  for (const file of payload.files) {
    const path = safeRelativePath(file.path);
    const destination = join(tempDir, path);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, Buffer.from(String(file.content), "base64"));
  }

  const dbPath = join(tempDir, "gir.sqlite");
  let deletedRows = 0;
  if (existsSync(dbPath)) {
    const db = new DatabaseSync(dbPath);
    try {
      db.exec("PRAGMA foreign_keys = ON");
      deletedRows = Number(db.prepare("DELETE FROM users WHERE id = ?").run(USER_ID).changes);
      db.exec("VACUUM");
      db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    } finally {
      db.close();
    }
  }

  const audioPrefix = `audio/${USER_ID}/`;
  const kept = payload.files.filter((file) => {
    const path = safeRelativePath(file.path);
    if (["gir.sqlite", "gir.sqlite-wal", "gir.sqlite-shm"].includes(path)) return false;
    if (path.startsWith(audioPrefix)) return false;
    return true;
  });
  kept.push({ path: "gir.sqlite", content: readFileSync(dbPath).toString("base64") });

  const nextPayload = {
    ...payload,
    files: kept,
    purgedUsers: Array.isArray(payload.purgedUsers) ? [...payload.purgedUsers, USER_ID] : [USER_ID],
    purgedAt: new Date().toISOString(),
  };
  writeFileSync(ARCHIVE, sealBackup(nextPayload, key), { mode: 0o600, encoding: "utf8" });
  console.log(`Purged ${deletedRows} user row(s) and matching audio from backup archive.`);
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
