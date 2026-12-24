import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { testPush } from "@/lib/api/reminders";

export const dynamic = "force-dynamic";
export const POST = handle("push.test", testPush, productionDeps);
