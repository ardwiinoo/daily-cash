#!/usr/bin/env node
// Membuat pasangan kunci VAPID untuk Web Push dan mencetaknya sebagai baris .env.
// Jalankan SEKALI di laptop/VPS, salin ke /srv/kas/.env (chmod 600). JANGAN di-commit atau ditempel ke obrolan/PR.
// Mengganti kunci akan membatalkan semua langganan yang ada (pengguna perlu mengaktifkan ulang pengingat).
import { createRequire } from "node:module";
const webpush = createRequire(import.meta.url)("web-push");

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log("# Tempel ke .env di VPS (jangan di-commit):");
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log("VAPID_SUBJECT=mailto:isi-email-anda@example.com   # ganti dengan alamat kontak Anda");
