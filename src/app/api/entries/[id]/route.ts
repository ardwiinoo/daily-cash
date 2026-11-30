import { deleteEntry, putEntry } from "@/lib/api/data-handlers";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
export async function PUT(req: Request, ctx: Ctx) {
  return putEntry(req, (await ctx.params).id);
}
export async function DELETE(req: Request, ctx: Ctx) {
  return deleteEntry(req, (await ctx.params).id);
}
