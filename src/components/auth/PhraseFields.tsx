"use client";

import { useRef, useState } from "react";
import { PHRASE_WORDS } from "@/lib/crypto/phrase-lite";

/** 12 kolom kata: saran otomatis, tempel penuh (12 kata sekaligus) didukung. Dipakai di Masuk dan Periksa frasa. */
export default function PhraseFields({ words, onChange, listId = "bip39-words" }: { words: string[]; onChange: (w: string[]) => void; listId?: string }) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  // Saran kata: daftar BIP-39 dimuat saat kolom pertama kali difokuskan, bukan di muatan awal halaman.
  const [suggest, setSuggest] = useState<readonly string[]>([]);
  const loadSuggest = () => {
    if (suggest.length === 0) void import("@/lib/crypto/mnemonic").then((m) => setSuggest(m.WORDS));
  };

  function setWord(i: number, v: string) {
    onChange(words.map((x, j) => (j === i ? v.trim().toLowerCase() : x)));
  }

  function onPaste(i: number, e: React.ClipboardEvent<HTMLInputElement>) {
    const parts = e.clipboardData.getData("text").normalize("NFKD").toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (parts.length < 2) return; // tempel satu kata biasa
    e.preventDefault();
    const start = parts.length >= PHRASE_WORDS ? 0 : i;
    const next = [...words];
    parts.slice(0, PHRASE_WORDS - start).forEach((p, k) => (next[start + k] = p));
    onChange(next);
    refs.current[Math.min(start + parts.length, PHRASE_WORDS - 1)]?.focus();
  }

  return (
    <>
      <datalist id={listId}>
        {suggest.map((w) => (
          <option key={w} value={w} />
        ))}
      </datalist>
      <div className="dc-phrase-inputs">
        {words.map((w, i) => (
          <label key={i} className="dc-field">
            <span className="dc-label">{i + 1}</span>
            <input
              ref={(el) => {
                refs.current[i] = el;
              }}
              className="dc-input"
              list={listId}
              value={w}
              onChange={(e) => setWord(i, e.target.value)}
              onPaste={(e) => onPaste(i, e)}
              onFocus={loadSuggest}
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
    </>
  );
}
