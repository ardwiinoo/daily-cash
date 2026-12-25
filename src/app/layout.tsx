import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Inter } from "next/font/google";
import "../styles/tokens.css";
import "../styles/base.css";
import { BRAND } from "./manifest";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Kas Harian",
  description: "Pencatat uang harian",
  icons: { icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }], apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Kas Harian", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // so that env(safe-area-inset-*) has values
  interactiveWidget: "resizes-content", // the on-screen keyboard shrinks the page instead of covering it
  themeColor: BRAND.theme,
};

// The CSP nonce is created per request, so every page renders dynamically.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <html lang="id" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}
