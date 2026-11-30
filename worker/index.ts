/// <reference lib="webworker" />
// Service worker tambahan (digabung oleh next-pwa ke sw.js): menerima push dan menangani ketukan notifikasi.
// Muatan push umum dan tanpa data pengguna (PRD 10); worker hanya menampilkannya.

declare const self: ServiceWorkerGlobalScope;

self.addEventListener("push", (event) => {
  let data: { title?: string; body?: string; url?: string } = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = {};
  }
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/";
  event.waitUntil(
    self.registration.showNotification(typeof data.title === "string" ? data.title : "Kas Harian", {
      body: typeof data.body === "string" ? data.body : "Sudah catat pengeluaran hari ini?",
      icon: "/icon-192x192.png",
      tag: "kas-pengingat", // satu notifikasi, tidak menumpuk
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url: string = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) {
          void c.navigate(url).catch(() => undefined);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

export {};
