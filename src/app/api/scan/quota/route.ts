import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { getScanQuota } from "@/lib/api/scan";

export const dynamic = "force-dynamic";
export const GET = handle("scan.quota", getScanQuota, productionDeps);
