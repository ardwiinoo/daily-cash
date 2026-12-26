import { redirect } from "next/navigation";
import { AppShell } from "@/components/app/AppShell";
import { currentSession } from "@/lib/server/current-user";
import { scanEnabled } from "@/lib/server/scan/settings";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!(await currentSession())) redirect("/masuk");
  return <AppShell scan={scanEnabled()}>{children}</AppShell>;
}
