import { inviteIsValid } from "@/lib/api/auth-handlers";
import RegisterFlow from "@/components/auth/RegisterFlow";
import Card from "@/components/ui/Card";

export const metadata = { title: "Daftar · Kas Harian" };

export default async function DaftarPage({ searchParams }: { searchParams: Promise<{ i?: string | string[] }> }) {
  const { i } = await searchParams;
  const token = typeof i === "string" ? i : "";
  if (!token || !(await inviteIsValid(token))) {
    return (
      <>
        <h1 className="dc-title">Pendaftaran hanya dengan undangan</h1>
        <Card>
          <p>Minta tautan undangan kepada pemilik aplikasi. Setiap undangan berlaku 7 hari dan hanya bisa dipakai sekali.</p>
        </Card>
        <p className="dc-subtitle">
          Sudah punya akun? <a href="/masuk" className="dc-link">Masuk dengan 12 kata</a>
        </p>
      </>
    );
  }
  return <RegisterFlow invite={token} />;
}
