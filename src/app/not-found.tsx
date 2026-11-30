import Link from "next/link";

export const metadata = { title: "Tidak ditemukan · Kas Harian" };

export default function NotFound() {
  return (
    <main className="dc-app">
      <h1 className="dc-title">Halaman tidak ditemukan</h1>
      <div className="dc-card dc-empty">
        <p>Alamat ini tidak ada atau sudah dipindahkan.</p>
        <Link href="/" className="dc-link">Ke beranda</Link>
      </div>
    </main>
  );
}
