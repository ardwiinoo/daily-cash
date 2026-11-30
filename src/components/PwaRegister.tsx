"use client";

import { useEffect } from "react";

/**
 * Mendaftarkan service worker setelah halaman selesai dimuat (tidak menghambat render awal).
 * Pengganti pendaftaran otomatis next-pwa (workbox-window menambah ±5 KB gzip ke JS awal).
 */
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}
