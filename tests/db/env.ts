// Synthetic local/CI database only. Nothing here is a real credential.
const host = process.env.TEST_PG_HOST ?? "127.0.0.1";
const port = process.env.TEST_PG_PORT ?? "54329";
const adminUser = process.env.TEST_PG_ADMIN_USER ?? "postgres";
const adminPassword = process.env.TEST_PG_ADMIN_PASSWORD ?? "test_admin_pw";

export const TEST_DB = "kas_test";
export const OWNER = { user: "kas_owner", password: "test_owner_pw" };
export const APP = { user: "kas_app", password: "test_app_pw" };

export function connString(user: string, password: string, db: string): string {
  const u = new URL("postgresql://placeholder");
  u.hostname = host;
  u.port = port;
  u.username = user;
  u.password = password;
  u.pathname = `/${db}`;
  return u.toString();
}

export const adminUrl = (db = "postgres") => connString(adminUser, adminPassword, db);
export const ownerUrl = () => connString(OWNER.user, OWNER.password, TEST_DB);
export const appUrl = () => connString(APP.user, APP.password, TEST_DB);
