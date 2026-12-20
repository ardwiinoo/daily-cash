// Standalone output does not include static assets or public/; copy them next to server.js
// so `npm run start` (node .next/standalone/server.js) serves a complete app.
import { cpSync, existsSync } from "node:fs";

const standalone = ".next/standalone";
if (!existsSync(standalone)) throw new Error("run `next build` first");
cpSync(".next/static", `${standalone}/.next/static`, { recursive: true });
if (existsSync("public")) cpSync("public", `${standalone}/public`, { recursive: true });
