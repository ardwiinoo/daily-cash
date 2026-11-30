import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Space_Mono } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";
import PwaRegister from "@/components/PwaRegister";
import { ToastProvider } from "@/components/ui/Toast";

// Font di-host sendiri saat build (tidak ada permintaan ke Google saat runtime; CSP tetap ketat).
// Variabelnya HARUS dipasang di <html>: token --font-sans dideklarasikan di :root, jadi var(--font-jakarta)
// yang hanya ada di <body> tidak terbaca di sana dan seluruh teks jatuh ke serif bawaan peramban.
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const spaceMono = Space_Mono({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-space-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kas Harian",
  description: "Catatan uang harian yang sederhana dan privat.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Kas Harian",
  },
};

// Pengguna boleh memperbesar layar (PRD 9.2): tanpa pembatas zoom.
export const viewport: Viewport = {
  themeColor: "#fbf8f3", // token-ok: metadata tidak bisa memakai var(); sama dengan --color-page
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Papan ketik mengecilkan area tampilan (bukan menutupi isian di bagian bawah).
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Render dinamis di setiap permintaan: nonce CSP dari proxy.ts hanya bisa dipasang di sini.
  await connection();
  return (
    <html lang="id" className={`${jakarta.variable} ${spaceMono.variable}`}>
      <body>
        <ToastProvider>{children}</ToastProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
