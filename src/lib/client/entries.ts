import { entryAad } from "@/lib/crypto/aad";
import { fromBase64, toBase64 } from "@/lib/crypto/encoding";
import { openJson, parseEntryContent, sealJson, type EntryContent } from "@/lib/crypto/envelope";
import type { EntryView } from "@/lib/domain/history";
import { monthRange } from "@/lib/domain/dates";
import type { QueueOp } from "@/lib/domain/queue";
import { KEY_VERSION, type Ctx } from "./ctx";
import { timed } from "./timed";

export type NewEntry = Omit<EntryContent, "v">;

export function newEntryId(): string {
  return crypto.randomUUID();
}

/** Seals an entry into a queue operation (ciphertext only). */
export async function sealEntry(ctx: Ctx, id: string, occurredOn: string, content: NewEntry, isNew: boolean, ts: number): Promise<QueueOp> {
  const sealed = await sealJson(ctx.key, { v: 1, ...content }, entryAad(ctx.userId, id, KEY_VERSION, 1));
  return { id, kind: "put", occurredOn, keyVersion: KEY_VERSION, ciphertext: toBase64(sealed), ts, isNew };
}

/** Opens one ciphertext; null content means it could not be read. */
export async function openEntry(ctx: Ctx, id: string, occurredOn: string, ciphertext: string, keyVersion = KEY_VERSION): Promise<EntryView> {
  const bytes = fromBase64(ciphertext);
  if (!bytes) return { id, occurredOn, content: null };
  let plain: unknown = null;
  try {
    plain = await openJson(ctx.key, bytes, entryAad(ctx.userId, id, keyVersion, 1));
  } catch {
    plain = null;
  }
  const content = parseEntryContent(plain);
  return { id, occurredOn, content: content ? { amt: content.amt, type: content.type, cat: content.cat, note: content.note, ts: content.ts, sub: content.sub } : null };
}

type Item = { id: string; occurred_on: string; ciphertext: string; key_version: number };
type Page = { items: Item[]; next_cursor: string | null };

export type Fetched = { ok: true; items: Item[] } | { ok: false; reason: "network" | "failed" };

/** Every page of a range (500 per request). Each request is given up after 10 seconds, so no screen waits forever. */
export async function fetchRange(ctx: Ctx, from?: string, to?: string, onPage?: (n: number) => void): Promise<Fetched> {
  const items: Item[] = [];
  const http = timed(ctx.http);
  let cursor: string | null = null;
  do {
    const q = new URLSearchParams({ limit: "500" });
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    if (cursor) q.set("cursor", cursor);
    const r = await http<Page>("GET", `/api/entries?${q}`);
    if (!r.ok) return { ok: false, reason: r.status === 0 ? "network" : "failed" };
    items.push(...r.data.items);
    onPage?.(items.length);
    cursor = r.data.next_cursor;
  } while (cursor);
  return { ok: true, items };
}

/** Decrypts in chunks so the screen stays responsive. */
export async function openAll(ctx: Ctx, items: Item[], chunk = 200): Promise<EntryView[]> {
  const out: EntryView[] = [];
  for (let i = 0; i < items.length; i += chunk) {
    out.push(...(await Promise.all(items.slice(i, i + chunk).map((it) => openEntry(ctx, it.id, it.occurred_on, it.ciphertext, it.key_version)))));
    if (i + chunk < items.length) await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}

/** Applies queued operations on top of what the server returned: pending puts show, pending deletes hide. */
export async function mergePending(ctx: Ctx, server: EntryView[], queue: QueueOp[], inRange: (date: string) => boolean): Promise<EntryView[]> {
  const byId = new Map(server.map((e) => [e.id, e]));
  for (const op of queue) {
    if (op.kind === "delete") byId.delete(op.id);
    else if (op.occurredOn && op.ciphertext) {
      const v = await openEntry(ctx, op.id, op.occurredOn, op.ciphertext, op.keyVersion);
      if (inRange(op.occurredOn)) byId.set(op.id, { ...v, pending: true });
      else byId.delete(op.id); // moved out of the range being shown
    }
  }
  return [...byId.values()];
}

export async function loadMonth(ctx: Ctx, anyDateInMonth: string, queue: QueueOp[]): Promise<{ ok: true; entries: EntryView[]; offline: boolean } | { ok: false; reason: string }> {
  const { from, to } = monthRange(anyDateInMonth);
  const f = await fetchRange(ctx, from, to);
  const inRange = (d: string) => d >= from && d <= to;
  if (!f.ok) {
    if (f.reason !== "network") return { ok: false, reason: f.reason };
    return { ok: true, entries: await mergePending(ctx, [], queue, inRange), offline: true };
  }
  return { ok: true, entries: await mergePending(ctx, await openAll(ctx, f.items), queue, inRange), offline: false };
}

export async function loadAll(ctx: Ctx, queue: QueueOp[], onPage?: (n: number) => void): Promise<{ ok: true; entries: EntryView[] } | { ok: false; reason: string }> {
  const f = await fetchRange(ctx, undefined, undefined, onPage);
  if (!f.ok) return { ok: false, reason: f.reason };
  return { ok: true, entries: await mergePending(ctx, await openAll(ctx, f.items), queue, () => true) };
}
