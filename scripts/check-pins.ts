import { readFileSync } from "node:fs";

export const PINNED = ["next", "prisma", "@prisma/client", "@prisma/adapter-pg"] as const;
const EXACT = /^\d+\.\d+\.\d+$/;

/** Returns the names of core dependencies that are not pinned to an exact version. */
export function findUnpinned(pkg: {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}): string[] {
  const all = { ...pkg.devDependencies, ...pkg.dependencies };
  return PINNED.filter((name) => !EXACT.test(all[name] ?? ""));
}

if (process.argv[1]?.endsWith("check-pins.ts")) {
  const bad = findUnpinned(JSON.parse(readFileSync("package.json", "utf8")));
  if (bad.length) {
    console.error(`Not pinned to an exact version: ${bad.join(", ")}`);
    process.exit(1);
  }
  console.log("check:pins ok");
}
