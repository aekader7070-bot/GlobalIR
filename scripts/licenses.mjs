/**
 * License inventory script.
 * Inventories workspace packages AND their direct production/dev dependencies
 * from node_modules, flagging copyleft for manual justification.
 * Prefers permissive licenses (MIT, ISC, Apache-2.0, BSD).
 * Exports docs/evidence/license-inventory.md.
 *
 * Run: node scripts/licenses.mjs
 */
import { readFileSync, existsSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

function readPkg(dir) {
  try {
    return JSON.parse(readFileSync(join(ROOT, dir, "package.json"), "utf8"));
  } catch {
    return null;
  }
}

function workspaceDirs(pattern) {
  const base = join(ROOT, pattern.replace("*", ""));
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => pattern.replace("*", e.name));
}

const workspacePackages = [
  readPkg("."),
  ...workspaceDirs("packages/*").map(readPkg),
  ...workspaceDirs("apps/*").map(readPkg),
].filter(Boolean);

// Collect direct dependency names from all workspace package.json files.
const depNames = new Set();
for (const p of workspacePackages) {
  for (const section of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
    const deps = p?.[section] || {};
    for (const name of Object.keys(deps)) depNames.add(name);
  }
}

const permissive = new Set([
  "MIT",
  "ISC",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
]);
const copyleft = new Set([
  "GPL-2.0",
  "GPL-3.0",
  "AGPL-3.0",
  "LGPL-2.1",
  "LGPL-3.0",
  "MPL-2.0", // weak copyleft; flag for review
]);

function depPkgPath(name) {
  if (name.startsWith("@")) {
    const [scope, pkgName] = name.split("/");
    return join(ROOT, "node_modules", scope, pkgName, "package.json");
  }
  return join(ROOT, "node_modules", name, "package.json");
}

const rows = [];
let flagged = 0;
let scanned = 0;

for (const name of [...depNames].sort()) {
  const depPath = depPkgPath(name);
  if (!existsSync(depPath)) {
    rows.push([name, "-", "NOT_INSTALLED", "UNKNOWN"]);
    continue;
  }
  let dep;
  try {
    dep = JSON.parse(readFileSync(depPath, "utf8"));
  } catch {
    rows.push([name, "-", "UNREADABLE", "UNKNOWN"]);
    continue;
  }
  scanned += 1;
  const license = dep.license || "UNKNOWN";
  const category = copyleft.has(license)
    ? "COPYLEFT"
    : permissive.has(license)
      ? "PERMISSIVE"
      : "UNKNOWN/OTHER";
  if (category === "COPYLEFT") flagged += 1;
  rows.push([name, dep.version || "-", license, category]);
}

const lines = [];
lines.push("# License Inventory");
lines.push("");
lines.push(`Generated: ${new Date().toISOString()}`);
lines.push("");
lines.push("## Workspace packages");
lines.push("");
lines.push("| Package | Version | License | Category |");
lines.push("|---------|---------|---------|----------|");
for (const p of workspacePackages) {
  if (!p || !p.name) continue;
  const license = p.license || "UNKNOWN";
  const category = copyleft.has(license)
    ? "COPYLEFT"
    : permissive.has(license)
      ? "PERMISSIVE"
      : "UNKNOWN/OTHER";
  lines.push(`| ${p.name} | ${p.version || "-"} | ${license} | ${category} |`);
}

lines.push("");
lines.push("## Direct dependencies (node_modules)");
lines.push("");
lines.push("| Package | Version | License | Category |");
lines.push("|---------|---------|---------|----------|");
for (const [name, version, license, category] of rows) {
  lines.push(`| ${name} | ${version} | ${license} | ${category} |`);
}

lines.push("");
lines.push("## Summary");
lines.push(`- Workspace packages: ${workspacePackages.length}`);
lines.push(`- Direct dependencies scanned: ${scanned}`);
lines.push(`- Copyleft-licensed dependencies: ${flagged}`);
lines.push("");
if (flagged > 0) {
  lines.push("> Copyleft packages require justification before shipping. Prefer permissive alternatives.");
} else {
  lines.push("> No copyleft dependencies found. Review UNKNOWN/NOT_INSTALLED entries manually.");
}

const outDir = join(ROOT, "docs", "evidence");
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "license-inventory.md"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
