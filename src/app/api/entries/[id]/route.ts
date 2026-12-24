import { handle } from "@/lib/api/common";
import { productionDeps } from "@/lib/api/deps";
import { deleteEntry, putEntry } from "@/lib/api/entries";

export const dynamic = "force-dynamic";
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle("entries.put", (r, d) => putEntry(r, d, id), productionDeps)(req);
}
export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle("entries.delete", (r, d) => deleteEntry(r, d, id), productionDeps)(req);
}
