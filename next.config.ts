import type { NextConfig } from "next";
import withPWA from "@ducanh2912/next-pwa";

const withPWAConfig = withPWA({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  // Jangan muat ulang halaman otomatis saat kembali daring: form yang sedang diisi bisa hilang,
  // dan antrean offline sudah mengirim ulang sendiri.
  reloadOnOnline: false,
  // Service worker tambahan untuk Web Push (worker/index.ts).
  customWorkerSrc: "worker",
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

export default withPWAConfig(nextConfig);
