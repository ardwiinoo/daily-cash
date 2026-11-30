"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { api } from "@/lib/client-api";
import { deriveAccountKeys } from "@/lib/crypto/derive";
import { toB64u } from "@/lib/crypto/encoding";
import { saveAccount } from "@/lib/crypto/keystore";
import { PHRASE_WORDS, WORDS, phraseToEntropy } from "@/lib/crypto/mnemonic";

const GENERIC = "Frasa tidak cocok";

/** Masuk dengan 12 kata: satu kolom per kata, saran otomatis, tempel penuh didukung. */
export default function LoginForm() {
  const router = useRouter();
  const [words, setWords] = useState<string[]>(Array(PHRASE_WORDS).fill(""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  function setWord(i: number, v: string) {
    setWords((w) => w.map((x, j) => (j === i ? v.trim().toLowerCase() : x)));
  }

  function onPaste(i: number, e: React.ClipboardEvent<HTMLInputElement>) {
    const parts = e.clipboardData.getData("text").normalize("NFKD").toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) return; // tempel satu kata biasa
    e.preventDefault();
    // Tempel penuh (12 kata) selalu mulai dari kolom pertama; sebagian mulai dari kolom saat ini.
    const start = parts.length >= PHRASE_WORDS ? 0 : i;
    setWords((w) => {
      const next = [...w];
      parts.slice(0, PHRASE_WORDS - start).forEach((p, k) => (next[start + k] = p));
      return next;
    });
    refs.current[Math.min(start + parts.length, PHRASE_WORDS - 1)]?.focus();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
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
    await saveAccount({ userId: res.data.userId, encKey: keys.encKey });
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
        <datalist id="bip39-words">
          {WORDS.map((w) => (
            <option key={w} value={w} />
          ))}
        </datalist>
        <Card>
          <div className="dc-phrase-inputs">
            {words.map((w, i) => (
              <label key={i} className="dc-field">
                <span className="dc-label">{i + 1}</span>
                <input
                  ref={(el) => {
                    refs.current[i] = el;
                  }}
                  className="dc-input"
                  list="bip39-words"
                  value={w}
                  onChange={(e) => setWord(i, e.target.value)}
                  onPaste={(e) => onPaste(i, e)}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  inputMode="text"
                  data-testid={`word-${i + 1}`}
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
        <Button type="submit" disabled={busy}>
          {busy ? "Memeriksa..." : "Masuk"}
        </Button>
        <p className="dc-subtitle">
          Belum punya akun? Pendaftaran hanya dengan undangan dari pemilik aplikasi.
        </p>
      </form>
    </>
  );
}
