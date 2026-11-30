import { headers } from "next/headers";
import { sessionFromRequest, type SessionInfo } from "./session";

/** Sesi untuk Server Component/layout. Identitas hanya dari cookie permintaan ini. */
export async function currentSession(): Promise<SessionInfo | null> {
  const h = await headers();
  return sessionFromRequest(new Request("http://internal/", { headers: new Headers(h) }));
}
