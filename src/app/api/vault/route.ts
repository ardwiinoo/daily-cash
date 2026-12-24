import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { getVault, putVault } from "@/lib/api/vault";

export const dynamic = "force-dynamic";
export const GET = handle("vault.get", getVault, productionDeps);
export const PUT = handle("vault.put", putVault, productionDeps);
