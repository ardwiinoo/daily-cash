import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { subscribePush, unsubscribePush } from "@/lib/api/reminders";

export const dynamic = "force-dynamic";
export const POST = handle("push.subscribe", subscribePush, productionDeps);
export const DELETE = handle("push.unsubscribe", unsubscribePush, productionDeps);
