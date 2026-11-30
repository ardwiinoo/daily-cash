import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import BottomNav from "@/components/BottomNav";
import DataGate from "@/components/app/DataGate";
import KeyGuard from "@/components/auth/KeyGuard";
import { currentSession } from "@/lib/auth/server-session";
import { DataProvider } from "@/lib/data/store";

// Semua halaman aplikasi: wajib sesi sah (cookie), kalau tidak ke /masuk.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await currentSession();
  if (!session) redirect("/masuk");
  return (
    <DataProvider>
      <main className="dc-app">
        <DataGate>{children}</DataGate>
      </main>
      <KeyGuard userId={session.userId} />
      <BottomNav />
    </DataProvider>
  );
}
