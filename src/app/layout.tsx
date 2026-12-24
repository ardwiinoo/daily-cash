import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Inter } from "next/font/google";
import "../styles/tokens.css";
import "../styles/base.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Kas Harian",
  description: "Pencatat uang harian",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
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
