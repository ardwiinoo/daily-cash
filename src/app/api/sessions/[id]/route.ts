import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { revokeSession } from "@/lib/api/auth";

export const dynamic = "force-dynamic";
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle("sessions.revoke", (r, d) => revokeSession(r, d, id), productionDeps)(req);
}
