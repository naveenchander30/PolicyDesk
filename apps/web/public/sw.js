/* global self, URL */
// Shows notifications, also while PolicyDesk is closed. It keeps no pages and no records.

self.addEventListener("push", (event) => {
  const { title, body, url, tag } = event.data?.json() ?? {};
  if (!title) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((pages) => {
      // Whoever is looking at this very chat sees the message anyway.
      if (pages.some((page) => page.focused && new URL(page.url).pathname === url && url.startsWith("/messages/"))) return;
      return self.registration.showNotification(title, {
        body, tag, renotify: true, icon: "/icons/192.png", badge: "/icons/badge.png", data: { url }
      });
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { url } = event.notification.data;
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then(async ([page]) => {
      if (!page) return self.clients.openWindow(url);
      await page.focus();
      // A page that this worker does not control cannot be led anywhere.
      return page.navigate(url).catch(() => self.clients.openWindow(url));
    })
  );
});

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
