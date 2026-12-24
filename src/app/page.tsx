import { redirect } from "next/navigation";
import { currentSession } from "@/lib/server/current-user";

export default async function Home() {
  if (!(await currentSession())) redirect("/masuk");
  return (
    <main>
      <h1>Kas Harian</h1>
      <p>Segera hadir.</p>
      <p>
        <a href="/profil">Profil</a>
      </p>
    </main>
  );
}
