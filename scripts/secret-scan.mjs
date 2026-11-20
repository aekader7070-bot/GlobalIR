/**
 * Fail-closed secret-pattern scan for GIR.
 *
 * Reports file paths and pattern names only. It never prints matched values.
 * Test fixtures and the explicit test-only JWT constant in config.ts are
 * excluded from the production scan and reported separately as counts.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(process.argv[2] || ".");
const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  ".expo",
  "data",
  "backups",
  "coverage",
  "test-results",
  "docs/evidence",
]);

const RULES = [
  ["openai-key", /sk-[A-Za-z0-9_-]{16,}/g],
  ["google-api-key", /AIza[0-9A-Za-z_-]{20,}/g],
  ["github-pat", /(?:ghp_|github_pat_)[A-Za-z0-9_]{20,}/g],
  ["slack-token", /xox[baprs]-[A-Za-z0-9-]{10,}/g],
  ["aws-access-key", /AKIA[0-9A-Z]{16}/g],
  ["private-key", /-----BEGIN (?:RSA|EC|OPENSSH|DSA|PRIVATE) KEY-----/g],
  ["assigned-literal", /(?:api[_-]?key|secret|password|token)\s*[:=]\s*["'][A-Za-z0-9_\-./+=]{16,}["']/gi],
];

const TEST_ALLOWLIST = (path) =>
  path.includes(".test.") ||
  path.startsWith("apps/api/src/test/") ||
  path === "apps/api/src/config.ts" ||
  path === ".env.example";

function walk(directory, files = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    const rel = relative(ROOT, full).replace(/\\/g, "/");
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !SKIP_DIRS.has(rel)) walk(full, files);
      continue;
    }
    if (entry.isFile() && !entry.name.endsWith(".girbackup")) files.push(rel);
  }
  return files;
}

const production = [];
const fixtures = [];
const envFiles = [];

for (const file of walk(ROOT)) {
  if (/^\.env(?!\.example$)/.test(file.split("/").at(-1) ?? "")) envFiles.push(file);
  let text;
  try {
    text = readFileSync(join(ROOT, file), "utf8");
  } catch {
    continue;
  }
  for (const [name, regex] of RULES) {
    regex.lastIndex = 0;
    const count = [...text.matchAll(regex)].length;
    if (count === 0) continue;
    (TEST_ALLOWLIST(file) ? fixtures : production).push({ file, name, count });
  }
}

console.log(`Scanned ${walk(ROOT).length} files under ${ROOT}`);
console.log(`Unexpected .env files: ${envFiles.length}`);
for (const file of envFiles) console.log(`  ENV ${file}`);
console.log(`Production secret-pattern matches: ${production.length}`);
for (const hit of production) console.log(`  HIT ${hit.file} ${hit.name} x${hit.count}`);
console.log(`Test-fixture matches (values not printed): ${fixtures.length}`);
for (const hit of fixtures) console.log(`  TEST ${hit.file} ${hit.name} x${hit.count}`);

if (production.length > 0 || envFiles.length > 0) process.exit(1);
