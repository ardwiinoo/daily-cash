import { NextResponse, type NextRequest } from "next/server";
import { BASE_HEADERS, buildCsp, newNonce } from "@/lib/server/csp";
import { isProduction } from "@/lib/server/env";

/**
 * Next 16 "proxy" (formerly middleware). Creates a fresh nonce per request and sets the CSP on the
 * request (so Next puts the nonce on its own scripts) and on the response. API responses only get
 * the basic headers. Pages become dynamic because of the per-request nonce.
 */
export function proxy(request: NextRequest) {
  const isApi = request.nextUrl.pathname.startsWith("/api/");
  const headers = new Headers(request.headers);
  let csp: string | null = null;
  if (!isApi) {
    const nonce = newNonce();
    csp = buildCsp(nonce, process.env.NODE_ENV === "development", isProduction());
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", csp);
  }
  const response = NextResponse.next({ request: { headers } });
  if (csp) response.headers.set("Content-Security-Policy", csp);
  for (const [k, v] of Object.entries(BASE_HEADERS)) response.headers.set(k, v);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
