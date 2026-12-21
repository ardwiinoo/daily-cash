import { describe, expect, it } from "vitest";
import { checkDir, checkSql } from "../../scripts/check-migrations";

describe("Destructive statement is rejected", () => {
  const cases: [string, string][] = [
    ["DROP COLUMN", 'ALTER TABLE "entries" DROP COLUMN "note";'],
    ["DROP TABLE", 'DROP TABLE "invites";'],
    ["RENAME", 'ALTER TABLE "entries" RENAME COLUMN "a" TO "b";'],
    ["ALTER COLUMN TYPE", 'ALTER TABLE "entries" ALTER COLUMN "key_version" TYPE BIGINT;'],
    ["SET NOT NULL", 'ALTER TABLE "entries" ALTER COLUMN "x" SET NOT NULL;'],
  ];
  for (const [name, sql] of cases) {
    it(`flags ${name} with file and line`, () => {
      const f = checkSql("prisma/migrations/x/migration.sql", `-- fine\nSELECT 1;\n${sql}\n`);
      expect(f).toEqual([{ file: "prisma/migrations/x/migration.sql", line: 3, statement: name }]);
    });
  }
  it("does not flag additive changes", () => {
    const sql = 'ALTER TABLE "entries" ADD COLUMN "tag" TEXT;\nCREATE TABLE "t" ("id" UUID);\nCREATE INDEX i ON "t"("id");';
    expect(checkSql("a.sql", sql)).toEqual([]);
  });
  it("ignores destructive words that only appear in comments", () => {
    expect(checkSql("a.sql", "-- we will DROP COLUMN later\nSELECT 1;")).toEqual([]);
  });
});

describe("Marked contract step is allowed", () => {
  it("accepts a statement preceded by a contract-ok marker with a reason", () => {
    const sql = '-- contract-ok: column unused since release 1.2\nALTER TABLE "entries" DROP COLUMN "note";';
    expect(checkSql("a.sql", sql)).toEqual([]);
  });
  it("rejects a marker without a reason or one that is not adjacent", () => {
    expect(checkSql("a.sql", '-- contract-ok:\nALTER TABLE "e" DROP COLUMN "n";')).toHaveLength(1);
    expect(checkSql("a.sql", '-- contract-ok: reason\nSELECT 1;\nALTER TABLE "e" DROP COLUMN "n";')).toHaveLength(1);
  });
});

describe("Existing migrations pass", () => {
  it("the repository migrations contain no unmarked destructive statement", () => {
    expect(checkDir("prisma/migrations")).toEqual([]);
  });
});
