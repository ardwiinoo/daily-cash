import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { createInvite, listInvites } from "@/lib/api/invites";

export const dynamic = "force-dynamic";
export const POST = handle("invites.create", createInvite, productionDeps);
export const GET = handle("invites.list", listInvites, productionDeps);
