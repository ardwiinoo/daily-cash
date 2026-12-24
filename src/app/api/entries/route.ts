import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { listEntries } from "@/lib/api/entries";

export const dynamic = "force-dynamic";
export const GET = handle("entries.list", listEntries, productionDeps);
