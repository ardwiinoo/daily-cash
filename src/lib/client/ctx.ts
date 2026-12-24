import type { ApiResult } from "./api";

/** The one function every client layer uses to reach the server; tests plug in the real handlers. */
export type Http = <T = unknown>(method: string, path: string, body?: unknown) => Promise<ApiResult<T>>;

/** Everything a signed-in device needs: who, how to talk, and the non-extractable key. */
export type Ctx = { http: Http; key: CryptoKey; userId: string };

export const KEY_VERSION = 1;
