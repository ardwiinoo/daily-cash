import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { deleteData } from "@/lib/api/account";

export const dynamic = "force-dynamic";
export const DELETE = handle("data.delete", deleteData, productionDeps);
