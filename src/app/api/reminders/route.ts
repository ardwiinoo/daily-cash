import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { getReminders, putReminders } from "@/lib/api/reminders";

export const dynamic = "force-dynamic";
export const GET = handle("reminders.get", getReminders, productionDeps);
export const PUT = handle("reminders.put", putReminders, productionDeps);
