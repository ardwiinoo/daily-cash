"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/components/auth/auth.module.css";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { checkInvite, signUp } from "@/lib/client/auth";
import { clearClipboard, copyText } from "@/lib/client/clipboard";
import { generatePhrase, loadWordlist, normalizePhrase, pickCheckPositions } from "@/lib/crypto/phrase";

type Step = "invite" | "phrase" | "check" | "made";

/** The phrase lives in a ref and in state of this component only; it is dropped when the flow ends. */
export function SignUpFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("invite");
  const [invite, setInvite] = useState("");
  const [words, setWords] = useState<string[]>([]);
  const [positions, setPositions] = useState<number[]>([]);
  const [answers, setAnswers] = useState<string[]>(["", "", ""]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const phrase = useRef("");
  const [copyNote, setCopyNote] = useState("");
  const copied = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** Best effort: empties the clipboard if this screen put the phrase there. */
  function wipeClipboard() {
    clearTimeout(timer.current);
    if (!copied.current) return;
    copied.current = false;
    void clearClipboard();
  }

  useEffect(
    () => () => {
      phrase.current = "";
      wipeClipboard();
    },
    [],
  );

  async function copyPhrase() {
    const done = await copyText(words.join(" "));
    if (!done) {
      setCopyNote("Menyalin belum bisa di sini. Tulis saja di kertas ya.");
      return;
    }
    copied.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(wipeClipboard, 60_000);
    setCopyNote("Frasa disalin. Simpan di pengelola kata sandi atau di kertas. Salinan di clipboard dihapus otomatis sebentar lagi.");
  }

  async function showPhrase(e: React.FormEvent) {
    e.preventDefault();
    if (!invite.trim()) {
      setError("Masukkan kode undangan dari pemilik.");
      return;
    }
    setError("");
    setBusy(true);
    const seen = await checkInvite(invite);
    if (seen !== "ok") {
      setError(
        seen === "limited"
          ? "Terlalu banyak percobaan. Coba lagi sebentar lagi."
          : seen === "network"
            ? "Belum bisa memeriksa kode. Cek koneksimu lalu coba lagi."
            : "Kode undangan tidak bisa dipakai. Mintalah kode baru dari pemilik.",
      );
      setBusy(false);
      return;
    }
    const list = await loadWordlist();
    phrase.current = generatePhrase(list);
    setWords(phrase.current.split(" "));
    setStep("phrase");
    setBusy(false);
  }

  function startCheck() {
    wipeClipboard();
    setCopyNote("");
    setPositions(pickCheckPositions());
    setAnswers(["", "", ""]);
    setError("");
    setStep("check");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const right = positions.every((p, i) => normalizePhrase(answers[i]) === words[p]);
    if (!right) {
      setError("Ada kata yang belum cocok. Coba lagi, atau lihat frasanya sekali lagi.");
      return;
    }
    setBusy(true);
    setError("");
    const r = await signUp(invite, phrase.current);
    setBusy(false);
    if (r.ok || r.reason === "key_not_saved") {
      phrase.current = "";
      setWords([]);
      if (r.ok) router.replace("/");
      else setStep("made");
      return;
    }
    setError(
      r.reason === "limited"
        ? "Terlalu banyak percobaan. Coba lagi sebentar lagi."
        : r.reason === "network"
          ? "Tidak ada sambungan. Coba lagi saat sinyal membaik."
          : "Kode undangan tidak bisa dipakai. Mintalah kode baru dari pemilik.",
    );
    setStep("invite");
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Buat akun</h1>
      {step === "invite" ? (
        <form className={styles.form} onSubmit={showPhrase}>
          <p className={styles.lead}>Kas Harian hanya untuk yang diundang. Masukkan kode undangan dari pemilik.</p>
          <Field label="Kode undangan" value={invite} onChange={(e) => setInvite(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <Button type="submit" disabled={busy}>Lanjut</Button>
          <p className={styles.meta}>
            Sudah punya akun? <a className={styles.link} href="/masuk">Masuk</a>
          </p>
        </form>
      ) : null}

      {step === "phrase" ? (
        <section className={styles.section}>
          <p className={styles.lead}>
            Ini 12 kata pemulihanmu. Tulis di kertas dan simpan di tempat aman. Kata-kata ini hanya ditampilkan sekali.
          </p>
          <ol className={styles.words} aria-label="Frasa pemulihan">
            {words.map((w, i) => (
              <li key={i} className={styles.word}>
                <span className={styles.num}>{i + 1}.</span> {w}
              </li>
            ))}
          </ol>
          <p className={styles.notice}>Kalau frasa hilang, data tidak bisa dipulihkan oleh siapa pun, termasuk pemilik server.</p>
          <Button variant="secondary" onClick={() => void copyPhrase()}>Salin frasa</Button>
          {copyNote ? <p className={styles.notice} role="status">{copyNote}</p> : null}
          <Button onClick={startCheck}>Sudah kutulis</Button>
        </section>
      ) : null}

      {step === "made" ? (
        <section className={styles.section}>
          <p className={styles.notice} role="alert">
            Akunmu sudah jadi, tapi kuncinya belum bisa disimpan di perangkat ini. Masuk dengan 12 kata yang baru kamu simpan ya. Tidak perlu undangan baru.
          </p>
          <a className={styles.link} href="/masuk">Masuk</a>
        </section>
      ) : null}

      {step === "check" ? (
        <form className={styles.form} onSubmit={submit}>
          <p className={styles.lead}>Sebelum lanjut, cek dulu ya. Ketik kata yang diminta.</p>
          {positions.map((p, i) => (
            <Field
              key={p}
              label={`Kata ke-${p + 1}`}
              value={answers[i]}
              onChange={(e) => setAnswers((a) => a.map((x, j) => (j === i ? e.target.value : x)))}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          ))}
          {error ? <p className={styles.error} role="alert">{error}</p> : null}
          <div className={styles.row}>
            <Button type="submit" disabled={busy}>Buat akun</Button>
            <Button variant="secondary" onClick={() => setStep("phrase")}>Lihat frasa lagi</Button>
          </div>
        </form>
      ) : null}
    </main>
  );
}
