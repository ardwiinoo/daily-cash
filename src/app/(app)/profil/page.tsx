import DevicesPanel from "@/components/auth/DevicesPanel";

export const metadata = { title: "Profil · Kas Harian" };

export default function Page() {
  return (
    <>
      <header>
        <h1 className="dc-title">Profil</h1>
        <p className="dc-subtitle">Keamanan akun. Pengaturan lain hadir di fase berikutnya.</p>
      </header>
      <DevicesPanel />
    </>
  );
}
