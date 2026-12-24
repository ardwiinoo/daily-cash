import { createHash, randomBytes } from "node:crypto";

/**
 * Local-only: creates the FIRST invite (the owner's). Prints the token once and a single SQL
 * statement that contains only the SHA-256 hash. Run that statement on the production database
 * as the `kas` role; `kas_app` cannot write `invites`. Nothing is written to disk.
 */
export function makeInvite(days = 7): { token: string; sql: string } {
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  const sql = `INSERT INTO invites (token_hash, expires_at, grants_owner) VALUES ('${hash}', now() + interval '${Math.floor(days)} days', true);`;
  return { token, sql };
}

if (process.argv[1]?.endsWith("make-invite.ts")) {
  const { token, sql } = makeInvite();
  console.log("Token (shown once, give it to the invitee, never store it):");
  console.log(token);
  console.log("\nRun this on the database as the kas role:");
  console.log(sql);
}
