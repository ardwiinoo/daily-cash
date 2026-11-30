// Panggilan API dari peramban. Cookie sesi HttpOnly dikirim otomatis oleh peramban;
// tidak ada token di JavaScript/localStorage. Origin ditambahkan peramban sendiri.

export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string; retryAfter?: number };

export async function api<T = Record<string, unknown>>(method: string, url: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return { ok: true, status: res.status, data: data as T };
    return {
      ok: false,
      status: res.status,
      error: typeof data.error === "string" ? data.error : "Terjadi kesalahan",
      retryAfter: Number(res.headers.get("retry-after")) || undefined,
    };
  } catch {
    return { ok: false, status: 0, error: "Tidak bisa terhubung. Periksa sinyal lalu coba lagi." };
  }
}
