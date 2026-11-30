import Link from "next/link";
import DevicesPanel from "@/components/auth/DevicesPanel";
import DataCard from "@/components/profil/DataCard";
import NameCard from "@/components/profil/NameCard";
import ReminderSettings from "@/components/profil/ReminderSettings";
import TargetSettings from "@/components/profil/TargetSettings";
import VerifyPhrase from "@/components/profil/VerifyPhrase";
import Card from "@/components/ui/Card";

export const metadata = { title: "Profil · Kas Harian" };

export default function Page() {
  return (
    <>
      <header>
        <h1 className="dc-title">Profil</h1>
        <p className="dc-subtitle">Nama, kategori, target, pengingat, keamanan, dan data Anda.</p>
      </header>

      <section className="dc-stack" aria-labelledby="sec-nama">
        <h2 id="sec-nama" className="dc-subtitle">
          Nama
        </h2>
        <NameCard />
      </section>

      <section className="dc-stack" aria-labelledby="sec-kategori">
        <h2 id="sec-kategori" className="dc-subtitle">
          Kategori
        </h2>
        <Card>
          <Link href="/profil/kategori" className="dc-link-card" data-testid="to-categories">
            <span>Atur kategori (urutan, nama, arsip)</span>
            <span aria-hidden="true">›</span>
          </Link>
        </Card>
      </section>

      <section className="dc-stack" aria-labelledby="sec-target">
        <h2 id="sec-target" className="dc-subtitle">
          Target
        </h2>
        <TargetSettings />
      </section>

      <section className="dc-stack" aria-labelledby="sec-pengingat">
        <h2 id="sec-pengingat" className="dc-subtitle">
          Pengingat
        </h2>
        <ReminderSettings />
      </section>

      <section className="dc-stack" aria-labelledby="sec-keamanan">
        <h2 id="sec-keamanan" className="dc-subtitle">
          Keamanan
        </h2>
        <VerifyPhrase />
        <DevicesPanel />
      </section>

      <section className="dc-stack" aria-labelledby="sec-data">
        <h2 id="sec-data" className="dc-subtitle">
          Data
        </h2>
        <DataCard />
      </section>

      <section className="dc-stack" aria-labelledby="sec-tentang">
        <h2 id="sec-tentang" className="dc-subtitle">
          Tentang
        </h2>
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
      </section>
    </>
  );
}
