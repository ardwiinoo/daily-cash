"use client";

import { useState } from "react";
import PhraseFields from "@/components/auth/PhraseFields";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Sheet from "@/components/ui/Sheet";
import { deriveAccountKeys } from "@/lib/crypto/derive";
import { toB64u } from "@/lib/crypto/encoding";
import { PHRASE_WORDS } from "@/lib/crypto/phrase-lite";
import { useData } from "@/lib/data/store";

/**
 * Periksa frasa: pengguna mengetik 12 kata dan aplikasi memastikan itu frasa akun ini.
 * Frasa TIDAK disimpan di perangkat (kunci enkripsi non-extractable, PRD 7.4), jadi aplikasi
 * tidak bisa menampilkannya kembali; hanya bisa memeriksa catatan yang Anda simpan.
 */
export default function VerifyPhrase() {
  const d = useData();
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <div className="dc-stack">
        <p>
          Lupa frasa berarti data tidak bisa dipulihkan siapa pun. Aplikasi tidak menyimpan frasa Anda, jadi tidak bisa menampilkannya lagi. Pastikan catatan Anda benar dengan memeriksanya di sini.
        </p>
        <Button variant="secondary" onClick={() => setOpen(true)} data-testid="verify-open">
          Periksa frasa saya
        </Button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="Periksa frasa">
        <VerifyBody authLookup={d.authLookup} onClose={() => setOpen(false)} />
      </Sheet>
    </Card>
  );
}

function VerifyBody({ authLookup, onClose }: { authLookup?: string; onClose: () => void }) {
  const [words, setWords] = useState<string[]>(Array(PHRASE_WORDS).fill(""));
  const [result, setResult] = useState<"ok" | "salah" | "ulang" | null>(null);

  async function check(e: React.FormEvent) {
    e.preventDefault();
    if (!authLookup) return setResult("ulang");
    const { phraseToEntropy } = await import("@/lib/crypto/mnemonic");
    const entropy = phraseToEntropy(words);
    if (!entropy) return setResult("salah");
    const keys = await deriveAccountKeys(entropy);
    setResult(toB64u(keys.authLookup) === authLookup ? "ok" : "salah");
    setWords(Array(PHRASE_WORDS).fill(""));
  }

  return (
    <form onSubmit={check} className="dc-stack" autoComplete="off">
      <PhraseFields words={words} onChange={setWords} listId="verify-words" />
      {result === "ok" && (
        <p className="dc-alert" role="status" data-testid="verify-ok">
          Frasa cocok dengan akun ini. Simpan di tempat aman.
        </p>
      )}
      {result === "salah" && (
        <p className="dc-error" role="alert" data-testid="verify-bad">
          Frasa tidak cocok.
        </p>
      )}
      {result === "ulang" && (
        <p className="dc-error" role="alert">
          Perangkat ini perlu masuk ulang dengan 12 kata sebelum bisa memeriksa frasa.
        </p>
      )}
      <div className="dc-row">
        <Button variant="secondary" onClick={onClose}>
          Tutup
        </Button>
        <Button type="submit" data-testid="verify-submit">
          Periksa
        </Button>
      </div>
    </form>
  );
}
