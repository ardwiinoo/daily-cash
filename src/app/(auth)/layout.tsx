import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth/server-session";

// Halaman masuk/daftar: tanpa bilah navigasi. Yang sudah punya sesi dikirim ke beranda.
export default async function AuthLayout({ children }: { children: ReactNode }) {
  if (await currentSession()) redirect("/");
  return <main className="dc-app">{children}</main>;
}
