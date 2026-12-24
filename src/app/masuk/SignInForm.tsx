"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "@/components/auth/auth.module.css";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { signIn } from "@/lib/client/auth";

export function SignInForm() {
  const router = useRouter();
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await signIn(phrase);
    setBusy(false);
    if (r.ok) {
      setPhrase("");
      router.replace("/profil");
      return;
    }
    setError(
      r.reason === "limited"
        ? "Terlalu banyak percobaan. Coba lagi sebentar lagi."
        : r.reason === "network"
          ? "Tidak ada sambungan. Coba lagi saat sinyal membaik."
          : "Frasa belum cocok. Coba periksa lagi tiap kata.",
    );
  }

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Masuk</h1>
      <form className={styles.form} onSubmit={submit}>
        <p className={styles.lead}>Ketik 12 kata pemulihanmu, dipisah spasi.</p>
        <Field
          label="Frasa pemulihan"
          value={phrase}
          onChange={(e) => setPhrase(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          error={error || undefined}
        />
        <Button type="submit" disabled={busy || !phrase.trim()}>Masuk</Button>
        <p className={styles.meta}>
          Belum punya akun? <a className={styles.link} href="/daftar">Buat akun dengan undangan</a>
        </p>
      </form>
    </main>
  );
}
