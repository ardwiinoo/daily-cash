import type { Http } from "./ctx";
import { NETWORK_MS, within } from "./within";

/** A request that takes too long counts as "no connection", so the usual fallback applies. For reads and the app start only. */
export const timed =
  (http: Http): Http =>
  (method, path, body) =>
    within(http(method, path, body) as ReturnType<typeof http<never>>, NETWORK_MS).catch(() => ({ ok: false as const, status: 0, error: "network" }));
