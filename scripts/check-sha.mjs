// Validates a commit SHA before it is used to deploy: exactly 40 lowercase hex characters.
// Plain Node (no install needed) so the deploy job can run it before anything else.
const SHA = /^[0-9a-f]{40}$/;

export function isValidSha(value) {
  return typeof value === "string" && SHA.test(value);
}

import { fileURLToPath } from "node:url";

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const value = process.argv[2];
  if (!isValidSha(value)) {
    console.error("invalid sha: expected 40 lowercase hex characters");
    process.exit(1);
  }
  console.log("sha ok");
}
