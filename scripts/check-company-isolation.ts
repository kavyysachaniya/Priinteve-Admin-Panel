// Fails if code could reach the database around company separation. Needs no database.
import assert from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// The only app code allowed to see every company.
const ALLOWED = [/^lib[\\/]prisma\.ts$/, /^lib[\\/]prisma-unscoped\.ts$/, /^lib[\\/]company-context\.ts$/, /^lib[\\/]services[\\/]platform[\\/]/];
const ROOTS = ["app", "components", "features", "lib", "auth.ts", "proxy.ts"];

function files(path: string): string[] {
  if (statSync(path).isFile()) return /\.tsx?$/.test(path) ? [path] : [];
  return readdirSync(path).flatMap((name) => files(join(path, name)));
}

const problems: string[] = [];
for (const file of ROOTS.flatMap((root) => files(root))) {
  if (ALLOWED.some((rule) => rule.test(file))) continue;
  const code = readFileSync(file, "utf8");
  if (/prisma-unscoped/.test(code)) problems.push(`${file}: imports the unscoped client`);
  if (/new PrismaClient\(/.test(code)) problems.push(`${file}: creates its own database client`);
  if (/prisma\.\$(queryRaw|executeRaw)/.test(code)) problems.push(`${file}: runs raw SQL outside the company's scope`);
  if (/prisma\.\$transaction\(\s*\[/.test(code)) problems.push(`${file}: uses the array form of $transaction`);
  // One company's name must never show to another. The installer's file name comes from the desktop app.
  const withoutInstallerName = code.replace(/Priinteve-Companion-Setup/g, "");
  if (/priinteve/i.test(withoutInstallerName)) problems.push(`${file}: mentions a specific company`);
}
assert.deepStrictEqual(problems, [], `Code that bypasses company separation:\n${problems.join("\n")}`);
console.log("PASS: check-company-isolation");
