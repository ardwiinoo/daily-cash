import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { postScan } from "@/lib/api/scan";

export const dynamic = "force-dynamic";
export const POST = handle("scan", postScan, productionDeps);
