import { redirect } from "next/navigation";
import { currentSession } from "@/lib/server/current-user";
import { KEY_MISSING } from "@/lib/client/navigate";
import { SignInForm } from "./SignInForm";

export const metadata = { title: "Masuk · Kas Harian" };

export default async function Page({ searchParams }: { searchParams: Promise<{ alasan?: string | string[] }> }) {
  if (await currentSession()) redirect("/");
  return <SignInForm keyMissing={(await searchParams).alasan === KEY_MISSING} />;
}
