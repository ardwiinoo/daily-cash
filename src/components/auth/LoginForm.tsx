"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { api } from "@/lib/client-api";
import { deriveAccountKeys } from "@/lib/crypto/derive";
import { toB64u } from "@/lib/crypto/encoding";
import { saveAccount } from "@/lib/crypto/keystore";
import { prepareLocalFor } from "@/lib/data/local";
import { PHRASE_WORDS } from "@/lib/crypto/phrase-lite";
import PhraseFields from "./PhraseFields";

const GENERIC = "Frasa tidak cocok";

/** Masuk dengan 12 kata: satu kolom per kata, saran otomatis, tempel penuh didukung. */
export default function LoginForm() {
  const router = useRouter();
  const [words, setWords] = useState<string[]>(Array(PHRASE_WORDS).fill(""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // daftar kata BIP-39 dimuat hanya saat dibutuhkan (menjaga JS awal kecil)
    const { phraseToEntropy } = await import("@/lib/crypto/mnemonic");
    const entropy = phraseToEntropy(words);
    if (!entropy) {
      setError(GENERIC); // kata asing, checksum salah, atau kurang: pesan sama
      return;
    }
    setBusy(true);
    const keys = await deriveAccountKeys(entropy);
    const res = await api<{ userId: string }>("POST", "/api/auth/login", {
      authLookup: toB64u(keys.authLookup),
      authSecret: toB64u(keys.authSecret),
    });
    if (!res.ok) {
      setError(res.status === 401 ? GENERIC : res.error);
      setBusy(false);
      return;
    }
    await prepareLocalFor(res.data.userId);
    await saveAccount({ userId: res.data.userId, encKey: keys.encKey, authLookup: toB64u(keys.authLookup) });
    setWords(Array(PHRASE_WORDS).fill(""));
    router.replace("/");
    router.refresh();
  }

  return (
    <>
      <header>
        <h1 className="dc-title">Masuk</h1>
        <p className="dc-subtitle">Ketik 12 kata pemulihan Anda, atau tempel semuanya sekaligus.</p>
      </header>
      <form onSubmit={submit} className="dc-stack" autoComplete="off">
        <Card>
          <PhraseFields words={words} onChange={setWords} />
        </Card>
        {error && (
          <p className="dc-error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Memeriksa..." : "Masuk"}
        </Button>
        <p className="dc-subtitle">Belum punya akun? Pendaftaran hanya dengan undangan dari pemilik aplikasi.</p>
      </form>
    </>
  );
}
