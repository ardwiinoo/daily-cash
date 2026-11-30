import Link from "next/link";
import DevicesPanel from "@/components/auth/DevicesPanel";
import LazyData from "@/components/profil/LazyData";
import NameCard from "@/components/profil/NameCard";
import LazyReminder from "@/components/profil/LazyReminder";
import TargetSettings from "@/components/profil/TargetSettings";
import VerifyPhrase from "@/components/profil/VerifyPhrase";
import Card from "@/components/ui/Card";
import Section from "@/components/ui/Section";

export const metadata = { title: "Profil · Kas Harian" };

export default function Page() {
  return (
    <>
      <header className="dc-page-header">
        <h1 className="dc-title">Profil</h1>
        <p className="dc-subtitle">Nama, kategori, target, pengingat, keamanan, dan data Anda.</p>
      </header>

      <Section id="sec-nama" title="Nama">
        <NameCard />
      </Section>

      <Section id="sec-kategori" title="Kategori">
        <Card>
          <Link href="/profil/kategori" className="dc-link-card" data-testid="to-categories">
            <span>Atur kategori (urutan, nama, arsip)</span>
            <span aria-hidden="true">›</span>
          </Link>
        </Card>
      </Section>

      <Section id="sec-target" title="Target">
        <TargetSettings />
      </Section>

      <Section id="sec-pengingat" title="Pengingat">
        <LazyReminder />
      </Section>

      <Section id="sec-keamanan" title="Keamanan">
        <VerifyPhrase />
        <DevicesPanel />
      </Section>

      <Section id="sec-data" title="Data">
        <LazyData />
      </Section>

      <Section id="sec-tentang" title="Tentang">
        <Card>
          <div className="dc-stack" data-testid="about">
            <p>
              <strong>Kas Harian</strong> · versi 2 (Fase 5)
            </p>
            <p>
              Catatan dan pengaturan Anda dienkripsi di perangkat ini (AES-256-GCM) dengan kunci yang diturunkan dari 12 kata Anda. Server hanya menyimpan data yang tidak terbaca, sehingga pemilik server tidak bisa membaca isinya.
            </p>
            <p>
              <strong>Batasnya:</strong> enkripsi berbasis web mengharuskan Anda mempercayai pemilik server untuk tidak mengirim kode berbahaya yang mencuri kunci. Kebijakan keamanan ketat dan kode sumber terbuka memperkecil risikonya, tetapi tidak menghapusnya. Perangkat yang terkena malware juga di luar perlindungan.
            </p>
            <p>
              <strong>Lupa 12 kata berarti data hilang.</strong> Tidak ada fitur &ldquo;lupa kata sandi&rdquo;.
            </p>
          </div>
        </Card>
      </Section>
    </>
  );
}
