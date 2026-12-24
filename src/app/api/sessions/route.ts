import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { listSessions } from "@/lib/api/auth";

export const dynamic = "force-dynamic";
export const GET = handle("sessions.list", listSessions, productionDeps);
