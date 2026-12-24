import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { logoutAll } from "@/lib/api/auth";

export const dynamic = "force-dynamic";
export const POST = handle("auth.logout_all", logoutAll, productionDeps);
