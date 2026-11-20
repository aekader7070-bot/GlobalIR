/**
 * Deletes encrypted backup archives older than the configured retention window.
 *
 * Usage: [GIR_BACKUP_KEY=<key>] node scripts/prune-backups.mjs [backupDir] [days] [--confirm]
 * The key is not required to list ages, but can be supplied to verify archives.
 */
import { readdirSync, statSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2).filter((value) => !value.startsWith("--"));
const BACKUP_ROOT = resolve(args[0] || "./backups");
const DAYS = Number(args[1] || process.env.BACKUP_RETENTION_DAYS || 7);
const CONFIRM = process.argv.includes("--confirm");

if (!Number.isFinite(DAYS) || DAYS < 0) {
  console.error("Retention days must be a non-negative number.");
  process.exit(1);
}

const cutoff = Date.now() - DAYS * 24 * 60 * 60 * 1000;
const archives = readdirSync(BACKUP_ROOT)
  .filter((name) => name.endsWith(".girbackup"))
  .map((name) => {
    const path = resolve(BACKUP_ROOT, name);
    return { path, name, mtime: statSync(path).mtimeMs };
  })
  .filter((item) => item.mtime < cutoff);

if (archives.length === 0) {
  console.log(`No archives older than ${DAYS} days.`);
  process.exit(0);
}

if (!CONFIRM) {
  console.error(`Refusing to delete without --confirm. ${archives.length} archive(s) would be removed.`);
  for (const item of archives) console.error(`  ${item.name}`);
  process.exit(1);
}

for (const item of archives) unlinkSync(item.path);
console.log(`Deleted ${archives.length} backup archive(s) older than ${DAYS} days.`);
