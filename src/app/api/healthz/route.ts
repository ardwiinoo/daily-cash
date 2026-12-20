import { healthz } from "@/lib/api/healthz";
import { pingDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return healthz(req, pingDb);
}
