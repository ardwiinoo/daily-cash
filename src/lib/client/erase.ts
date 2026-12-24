import type { Http } from "./ctx";
import type { QueueStore } from "./queue-store";

/** Deletes all data or the whole account on the server, then forgets everything local that belongs to it. */
export async function erase(http: Http, store: QueueStore, scope: "data" | "account"): Promise<{ ok: boolean; status: number }> {
  const r = await http("DELETE", scope === "data" ? "/api/data" : "/api/account", { confirm: "HAPUS" });
  if (r.ok) await store.clear();
  return { ok: r.ok, status: r.status };
}
