/**
 * Encrypted backup for the GIR MVP.
 *
 * Creates a consistent SQLite snapshot with VACUUM INTO, collects nested audio
 * assets, and writes one AES-256-GCM encrypted archive. The key is read only
 * from GIR_BACKUP_KEY and is never printed or stored in the archive.
 *
 * Usage: GIR_BACKUP_KEY=<base64:32bytes> node scripts/backup.mjs [dataDir] [backupDir]
 * Defaults: dataDir=./data, backupDir=./backups
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { BACKUP_FORMAT, loadBackupKey, sealBackup } from "./lib/backup-crypto.mjs";

const DATA_DIR = resolve(process.argv[2] || "./data");
const BACKUP_ROOT = resolve(process.argv[3] || "./backups");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const archivePath = join(BACKUP_ROOT, `gir-backup-${stamp}.girbackup`);

const key = loadBackupKey();
if (!existsSync(DATA_DIR)) {
  console.error(`Data dir not found: ${DATA_DIR}`);
  process.exit(1);
}

function collectFiles(directory, prefix, files) {
  if (!existsSync(directory)) return;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const source = join(directory, entry.name);
    const relativePath = `${prefix}${entry.name}`;
    if (entry.isDirectory()) collectFiles(source, `${relativePath}/`, files);
    else if (entry.isFile()) {
      files.push({
        path: relativePath,
        content: readFileSync(source).toString("base64"),
      });
    }
  }
}

const files = [];
const dbPath = join(DATA_DIR, "gir.sqlite");
let snapshotOk = false;

if (existsSync(dbPath)) {
  const snapshotPath = join(tmpdir(), `gir-snapshot-${randomUUID()}.sqlite`);
  try {
    const db = new DatabaseSync(dbPath);
    try {
      // VACUUM INTO produces a consistent snapshot even while the API is running.
      db.exec(`VACUUM INTO '${snapshotPath.replace(/'/g, "''")}'`);
      snapshotOk = true;
    } finally {
      db.close();
    }
    files.push({ path: "gir.sqlite", content: readFileSync(snapshotPath).toString("base64") });
  } finally {
    rmSync(snapshotPath, { force: true });
  }
}

if (!snapshotOk) {
  // No database yet (fresh install): preserve any raw SQLite files that exist.
  for (const name of ["gir.sqlite", "gir.sqlite-wal", "gir.sqlite-shm"]) {
    const path = join(DATA_DIR, name);
    if (existsSync(path)) files.push({ path: name, content: readFileSync(path).toString("base64") });
  }
}

collectFiles(join(DATA_DIR, "audio"), "audio/", files);

const payload = {
  format: BACKUP_FORMAT,
  createdAt: new Date().toISOString(),
  dataDir: DATA_DIR,
  snapshotOk,
  files,
};

mkdirSync(BACKUP_ROOT, { recursive: true });
writeFileSync(archivePath, sealBackup(payload, key), { mode: 0o600, encoding: "utf8" });

console.log(`Encrypted backup created: ${archivePath}`);
console.log(`Files archived: ${files.length} (SQLite snapshot: ${snapshotOk ? "consistent" : "raw/none"})`);
console.log("Keep GIR_BACKUP_KEY outside the repository; without it this archive cannot be restored.");
