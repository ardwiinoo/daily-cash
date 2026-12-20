import { describe, expect, it } from "vitest";
import { scanText } from "../../scripts/scan-secrets";

// Fixtures are assembled at runtime so this file never contains a secret-shaped literal.
const dash = "-".repeat(5);
const privateKey = `${dash}BEGIN ` + `RSA PRIVATE KEY${dash}`;
const urlWithPassword = "postgres" + "://app_user:" + "hunter2hunter2" + "@db.internal:5432/kas";

describe("Secret written in code", () => {
  it("flags a private key and does not print the value", () => {
    const f = scanText("src/a.ts", `const k = \`${privateKey}\`;\n`);
    expect(f).toEqual([{ file: "src/a.ts", line: 1, kind: "private-key" }]);
    expect(JSON.stringify(f)).not.toContain("RSA");
  });

  it("flags a DATABASE_URL carrying a password", () => {
    const f = scanText("src/db.ts", `x\nconst DATABASE_URL = "${urlWithPassword}";\n`);
    expect(f.map((x) => `${x.line}:${x.kind}`)).toContain("2:url-with-password");
    expect(JSON.stringify(f)).not.toContain("hunter2");
  });

  it("flags cloud and VCS tokens and assigned secrets", () => {
    const aws = "AK" + "IA" + "ABCDEFGHIJKLMNOP";
    const gh = "gh" + "p_" + "a".repeat(36);
    const assigned = 'const apiKey = "' + "abcd1234efgh5678ijkl" + '";';
    expect(scanText("a.ts", aws)[0]?.kind).toBe("aws-access-key");
    expect(scanText("a.ts", gh)[0]?.kind).toBe("github-token");
    expect(scanText("a.ts", assigned)[0]?.kind).toBe("assigned-secret");
  });

  it("does not flag URLs without a password, empty assignments, or env var reads", () => {
    expect(scanText("a.ts", 'const u = "https://example.com/path";')).toEqual([]);
    expect(scanText("a.ts", "const url = process.env.DATABASE_URL;")).toEqual([]);
    expect(scanText("a.ts", 'const password = "";')).toEqual([]);
    expect(scanText("a.ts", "postgres://localhost:5432/kas")).toEqual([]);
  });

  it("rejects committed .env files but allows .env.example with empty values only", () => {
    expect(scanText(".env", "A=")[0]?.kind).toBe("env-file-committed");
    expect(scanText(".env.production", "A=")[0]?.kind).toBe("env-file-committed");
    expect(scanText(".env.example", "DATABASE_URL=\nOTHER=\n# note")).toEqual([]);
    expect(scanText(".env.example", "DATABASE_URL=something")[0]?.kind).toBe("env-example-has-value");
  });
});
