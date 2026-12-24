import { redirect } from "next/navigation";
import { currentSession } from "@/lib/server/current-user";
import { SignInForm } from "./SignInForm";

export const metadata = { title: "Masuk · Kas Harian" };

export default async function Page() {
  if (await currentSession()) redirect("/profil");
  return <SignInForm />;
}
