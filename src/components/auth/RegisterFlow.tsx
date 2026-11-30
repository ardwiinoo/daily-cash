"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { api } from "@/lib/client-api";
import { deriveAccountKeys } from "@/lib/crypto/derive";
import { toB64u } from "@/lib/crypto/encoding";
import { saveAccount } from "@/lib/crypto/keystore";
import { prepareLocalFor } from "@/lib/data/local";
import { checkRetest, generateEntropy, pickRetestIndices } from "@/lib/crypto/phrase-lite";

type Step = "intro" | "show" | "retest" | "saving";

/**
 * Pendaftaran (PRD 6.1): frasa dibuat DI PERAMBAN, tampil sekali, diuji ulang
 * (3 kata acak) sebelum akun dibuat. Server hanya menerima auth_lookup dan
 * auth_secret; enc_key tidak pernah dikirim.
 */
export default function RegisterFlow({ invite }: { invite: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("intro");
  const [entropy] = useState(() => generateEntropy());
  // 12 kata dihitung setelah daftar kata BIP-39 dimuat (impor dinamis; menjaga JS awal kecil)
  const [phraseOrNull, setPhrase] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    void import("@/lib/crypto/mnemonic").then((m) => live && setPhrase(m.entropyToPhrase(entropy)));
    return () => {
      live = false;
    };
  }, [entropy]);
  const phrase = phraseOrNull ?? [];
  const [indices, setIndices] = useState<number[]>([]);
  const [answers, setAnswers] = useState<string[]>(["", "", ""]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"ok" | "gagal" | null>(null);
  const [saved, setSaved] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(phrase.join(" "));
      setCopied("ok");
    } catch {
      setCopied("gagal");
    }
  }

  function toRetest() {
    setIndices(pickRetestIndices());
    setAnswers(["", "", ""]);
    setError(null);
    setStep("retest");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!checkRetest(phrase, indices, answers)) {
      setError("Ada kata yang belum cocok. Periksa lagi catatan frasa Anda.");
      return;
    }
    setStep("saving");
    setError(null);
    const keys = await deriveAccountKeys(entropy);
    const res = await api<{ userId: string }>("POST", "/api/auth/register", {
      invite,
      authLookup: toB64u(keys.authLookup),
      authSecret: toB64u(keys.authSecret),
    });
    if (!res.ok) {
      setError(res.status === 429 ? "Terlalu banyak percobaan. Coba lagi nanti." : res.error);
      setStep("retest");
      return;
    }
    await prepareLocalFor(res.data.userId);
    await saveAccount({ userId: res.data.userId, encKey: keys.encKey, authLookup: toB64u(keys.authLookup) });
    router.replace("/");
    router.refresh();
  }

  if (step === "intro") {
    return (
      <>
        <header>
          <h1 className="dc-title">Buat akun</h1>
          <p className="dc-subtitle">Tanpa nama pengguna dan kata sandi. Akun Anda dilindungi 12 kata rahasia.</p>
        </header>
        <Card>
          <div className="dc-stack">
            <p>
              Catatan Anda dienkripsi di perangkat ini. Server hanya menyimpan data yang tidak terbaca, sehingga pemilik server pun tidak bisa membukanya.
            </p>
            <p className="dc-alert" role="note">
              <strong>Penting:</strong> jika frasa hilang, data tidak bisa dipulihkan oleh siapa pun. Tidak ada fitur &ldquo;lupa kata sandi&rdquo;.
            </p>
            <Button onClick={() => setStep("show")} disabled={!phraseOrNull}>
              Buat 12 kata saya
            </Button>
          </div>
        </Card>
      </>
    );
  }

  if (step === "show") {
    return (
      <>
        <header>
          <h1 className="dc-title">Catat 12 kata ini</h1>
          <p className="dc-subtitle">Tulis di kertas atau simpan di pengelola kata sandi. Urutannya penting.</p>
        </header>
        <Card>
          <ol className="dc-phrase" aria-label="Frasa pemulihan 12 kata" data-testid="phrase">
            {phrase.map((w, i) => (
              <li key={i}>
                <span className="dc-label">{i + 1}</span> <span className="dc-mono">{w}</span>
              </li>
            ))}
          </ol>
          <div className="dc-row dc-mt">
            <Button variant="secondary" onClick={copy}>
              Salin
            </Button>
            {copied === "ok" && <span className="dc-subtitle">Tersalin. Simpan lalu hapus dari papan klip.</span>}
            {copied === "gagal" && <span className="dc-subtitle">Tidak bisa menyalin otomatis. Tulis manual.</span>}
          </div>
        </Card>
        <p className="dc-alert" role="note">
          <strong>Lupa frasa = data hilang.</strong> Frasa ini hanya ditampilkan sekali. Jangan bagikan kepada siapa pun.
        </p>
        <label className="dc-check">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          <span>Saya sudah menyimpan 12 kata ini</span>
        </label>
        <Button disabled={!saved} onClick={toRetest}>
          Lanjut ke uji ulang
        </Button>
      </>
    );
  }

  return (
    <>
      <header>
        <h1 className="dc-title">Uji ulang</h1>
        <p className="dc-subtitle">Ketik tiga kata berikut dari catatan Anda untuk memastikan frasa tersimpan benar.</p>
      </header>
      <form onSubmit={submit} className="dc-stack" autoComplete="off">
        <Card>
          <div className="dc-stack">
            {indices.map((idx, n) => (
              <label key={idx} className="dc-field">
                <span className="dc-label">Kata ke-{idx + 1}</span>
                <input
                  className="dc-input"
                  value={answers[n]}
                  onChange={(e) => setAnswers((a) => a.map((v, j) => (j === n ? e.target.value : v)))}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  required
                  data-testid={`retest-${idx + 1}`}
                />
              </label>
            ))}
          </div>
        </Card>
        {error && (
          <p className="dc-error" role="alert">
            {error}
          </p>
        )}
        <div className="dc-row">
          <Button variant="secondary" onClick={() => setStep("show")} disabled={step === "saving"}>
            Lihat frasa lagi
          </Button>
          <Button type="submit" disabled={step === "saving"}>
            {step === "saving" ? "Membuat akun..." : "Buat akun"}
          </Button>
        </div>
      </form>
    </>
  );
}
