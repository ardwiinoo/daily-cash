import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export type Finding = { file: string; line: number; statement: string };

// Statements that break the previous app version, which keeps running during a migration
// and after a rollback. A `-- contract-ok: <reason>` comment on the line before allows one.
const DESTRUCTIVE: { name: string; re: RegExp }[] = [
  { name: "DROP COLUMN", re: /\bDROP\s+COLUMN\b/i },
  { name: "DROP TABLE", re: /\bDROP\s+TABLE\b/i },
  { name: "RENAME", re: /\bRENAME\b/i },
  { name: "ALTER COLUMN TYPE", re: /\bALTER\s+COLUMN\b[^;]*\b(?:SET\s+DATA\s+)?TYPE\b/i },
  { name: "SET NOT NULL", re: /\bSET\s+NOT\s+NULL\b/i },
];
const MARKER = /^\s*--\s*contract-ok:\s*\S+/i;

export function checkSql(file: string, sql: string): Finding[] {
  const out: Finding[] = [];
  const lines = sql.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const code = raw.replace(/--.*$/, ""); // ignore comments when matching
    if (!code.trim()) return;
    for (const d of DESTRUCTIVE) {
      if (!d.re.test(code)) continue;
      // marker on the previous non-empty line
      let j = i - 1;
      while (j >= 0 && !lines[j].trim()) j--;
      if (j >= 0 && MARKER.test(lines[j])) continue;
      out.push({ file, line: i + 1, statement: d.name });
    }
  });
  return out;
}

function sqlFiles(root: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(root)) {
    const p = join(root, name);
    if (statSync(p).isDirectory()) out.push(...sqlFiles(p));
    else if (name.endsWith(".sql")) out.push(p);
  }
  return out;
}

export function checkDir(root: string): Finding[] {
  return sqlFiles(root).flatMap((f) => checkSql(f.split("\\").join("/"), readFileSync(f, "utf8")));
}

if (process.argv[1]?.endsWith("check-migrations.ts")) {
  const found = checkDir("prisma/migrations");
  for (const f of found) console.error(`${f.file}:${f.line} ${f.statement} is not backward compatible (add "-- contract-ok: <reason>" only for a deliberate contract step)`);
  if (found.length) process.exit(1);
  console.log("check:migrations ok");
}
