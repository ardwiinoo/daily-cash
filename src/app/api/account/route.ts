import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { deleteAccount } from "@/lib/api/account";

export const dynamic = "force-dynamic";
export const DELETE = handle("account.delete", deleteAccount, productionDeps);
