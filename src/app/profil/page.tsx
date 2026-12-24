import { redirect } from "next/navigation";
import { currentSession } from "@/lib/server/current-user";
import { ProfileClient } from "./ProfileClient";

export const metadata = { title: "Profil · Kas Harian" };

export default async function Page() {
  if (!(await currentSession())) redirect("/masuk");
  return <ProfileClient />;
}
