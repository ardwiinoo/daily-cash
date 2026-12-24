import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { register } from "@/lib/api/auth";

export const dynamic = "force-dynamic";
export const POST = handle("auth.register", register, productionDeps);
