import { cookies } from "next/headers";
import { authenticate, type Auth } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { COOKIE_NAME } from "./session";

/** For server components: the signed-in user from the cookie, or null. Never from the URL. */
export async function currentSession(): Promise<Auth | null> {
  const jar = await cookies();
  const c = jar.get(COOKIE_NAME);
  if (!c) return null;
  const req = new Request("http://internal.invalid/", { headers: { cookie: `${COOKIE_NAME}=${c.value}` } });
  try {
    return await authenticate(req, productionDeps());
  } catch {
    return null;
  }
}
