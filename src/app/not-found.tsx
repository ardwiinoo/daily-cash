export const metadata = { title: "Halaman tidak ditemukan · Kas Harian" };

export default function NotFound() {
  return (
    <main className="err-page">
      <h1>Halamannya tidak ketemu</h1>
      <p>Alamat ini tidak ada. Kembali ke Catat saja ya.</p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/">Ke Catat</a>
    </main>
  );
}
