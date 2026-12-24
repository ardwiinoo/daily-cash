import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { session } from "@/lib/api/auth";

export const dynamic = "force-dynamic";
export const GET = handle("auth.session", session, productionDeps);
