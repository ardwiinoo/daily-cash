import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import BottomNav from "@/components/BottomNav";
import KeyGuard from "@/components/auth/KeyGuard";
import { currentSession } from "@/lib/auth/server-session";

// Semua halaman aplikasi: wajib sesi sah (cookie), kalau tidak ke /masuk.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await currentSession();
  if (!session) redirect("/masuk");
  return (
    <>
      <main className="dc-app">{children}</main>
      <KeyGuard userId={session.userId} />
      <BottomNav />
    </>
  );
}
