import { redirect } from "next/navigation";
import { currentSession } from "@/lib/server/current-user";
import { SignUpFlow } from "./SignUpFlow";

export const metadata = { title: "Buat akun · Kas Harian" };

export default async function Page() {
  if (await currentSession()) redirect("/profil");
  return <SignUpFlow />;
}
