import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { login } from "@/lib/api/auth";

export const dynamic = "force-dynamic";
export const POST = handle("auth.login", login, productionDeps);
