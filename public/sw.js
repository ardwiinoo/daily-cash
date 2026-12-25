// Push only. No fetch handler and no Cache Storage: pages, RSC payloads and /api/* are never cached.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title : "Kas Harian";
  const body = typeof data.body === "string" && data.body ? data.body : "Sudah mencatat hari ini? Satu menit cukup.";
  event.waitUntil(self.registration.showNotification(title, { body, tag: "kas-pengingat", icon: "/icons/icon-192.png" }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => "focus" in c);
      return open ? open.focus() : self.clients.openWindow("/");
    }),
  );
});
