import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

export type Finding = { file: string; line: number; kind: string };

const RULES: { kind: string; re: RegExp }[] = [
  { kind: "private-key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { kind: "url-with-password", re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@"'`]+:[^\s@"'`/]{3,}@[^\s"'`]+/i },
  { kind: "aws-access-key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { kind: "github-token", re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { kind: "slack-token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
  { kind: "jwt", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { kind: "assigned-secret", re: /\b(?:secret|token|password|passwd|api[_-]?key|private[_-]?key|vapid[_-]?private)\w*\s*[:=]\s*["'][A-Za-z0-9+/_=.-]{16,}["']/i },
];

/** Scan text. Only file, line, and kind are reported, never the matched value. */
export function scanText(file: string, text: string): Finding[] {
  const out: Finding[] = [];
  const name = basename(file);
  if (/^\.env(\..+)?$/.test(name) && name !== ".env.example") out.push({ file, line: 1, kind: "env-file-committed" });
  text.split(/\r?\n/).forEach((line, i) => {
    if (name === ".env.example") {
      if (/^[A-Z_][A-Z0-9_]*=.+$/.test(line)) out.push({ file, line: i + 1, kind: "env-example-has-value" });
      return;
    }
    for (const r of RULES) if (r.re.test(line)) out.push({ file, line: i + 1, kind: r.kind });
  });
  return out;
}

const SKIP = /(^|\/)(package-lock\.json|node_modules|\.next)(\/|$)|\.(png|jpg|jpeg|gif|ico|woff2?|ttf|pdf)$/i;

export function trackedFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8" });
  return out.split("\0").filter((f) => f && !SKIP.test(f));
}

if (process.argv[1]?.endsWith("scan-secrets.ts")) {
  const findings: Finding[] = [];
  for (const f of trackedFiles()) {
    let text: string;
    try {
      text = readFileSync(f, "utf8");
    } catch {
      continue; // deleted or unreadable
    }
    findings.push(...scanText(f, text));
  }
  for (const f of findings) console.error(`${f.file}:${f.line} possible secret (${f.kind}); value not shown`);
  if (findings.length) process.exit(1);
  console.log("scan:secrets ok");
}
