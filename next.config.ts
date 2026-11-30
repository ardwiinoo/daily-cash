import type { NextConfig } from "next";
import withPWA from "@ducanh2912/next-pwa";

const withPWAConfig = withPWA({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  // Pendaftaran dilakukan sendiri oleh PwaRegister (setelah load) agar workbox-window tidak masuk JS awal.
  register: false,
  // Jangan muat ulang halaman otomatis saat kembali daring: form yang sedang diisi bisa hilang,
  // dan antrean offline sudah mengirim ulang sendiri.
  reloadOnOnline: false,
  // Service worker tambahan untuk Web Push (worker/index.ts).
  customWorkerSrc: "worker",
  // KEAMANAN: service worker TIDAK boleh menyimpan respons dinamis (halaman, RSC, /api/*): isinya khusus
  // pengguna dan akan tertinggal di perangkat setelah keluar. Hanya aset statis (berhash/gambar/font) di-cache.
  cacheStartUrl: false,
  dynamicStartUrl: false,
  extendDefaultRuntimeCaching: false,
  workboxOptions: {
    disableDevLogs: true,
    runtimeCaching: [
      {
        urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) => sameOrigin && url.pathname.startsWith("/_next/static/"),
        handler: "CacheFirst",
        options: { cacheName: "next-static", expiration: { maxEntries: 128, maxAgeSeconds: 365 * 24 * 60 * 60 } },
      },
      {
        urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) => sameOrigin && /\.(?:png|svg|ico|woff2?)$/i.test(url.pathname),
        handler: "CacheFirst",
        options: { cacheName: "static-assets", expiration: { maxEntries: 64, maxAgeSeconds: 30 * 24 * 60 * 60 } },
      },
    ],
  },
});

const nextConfig: NextConfig = {
  output: "standalone",
  // web-push memakai modul bawaan Node; jangan dibundel.
  serverExternalPackages: ["web-push"],
  // Subresource Integrity untuk berkas JS statis (PRD 13).
  experimental: { sri: { algorithm: "sha256" } },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

const pwaConfig = withPWAConfig(nextConfig);
const pwaWebpack = pwaConfig.webpack;

/**
 * next-pwa selalu menyisipkan `sw-entry.js` (workbox-window, ±5 KB gzip) ke bundel utama walau `register: false`.
 * Kita mendaftarkan service worker sendiri (PwaRegister) dan tidak memakai fitur sw-entry (muat ulang saat daring,
 * cache navigasi, fallback), jadi entri itu dibuang agar JS awal tetap di bawah anggaran 150 KB (PRD 9.2).
 * Pembangunan sw.js (precache, aturan cache) tidak terpengaruh.
 */
pwaConfig.webpack = (config, options) => {
  const out = pwaWebpack ? pwaWebpack(config, options) : config;
  if (process.env.ANALYZE_JSON && !options.isServer) {
    // Hanya diagnosis ukuran bundel: ANALYZE_JSON=1 npm run build -> .next/analyze/client.json
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { BundleAnalyzerPlugin } = require("webpack-bundle-analyzer");
    out.plugins.push(new BundleAnalyzerPlugin({ analyzerMode: "json", reportFilename: "analyze/client.json", openAnalyzer: false }));
  }
  const entry = out.entry;
  out.entry = async () => {
    const e = await (typeof entry === "function" ? entry() : entry);
    for (const key of ["main.js", "main-app"]) {
      const v = e[key];
      if (Array.isArray(v)) e[key] = v.filter((x: unknown) => !(typeof x === "string" && /next-pwa[\\/]dist[\\/]sw-entry\.js$/.test(x)));
    }
    return e;
  };
  return out;
};

export default pwaConfig;
