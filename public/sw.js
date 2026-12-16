/* Meet to Manage service worker.
 * Deliberately small: it makes the portal installable and gives an offline fallback page, and it never touches
 * API, realtime or video traffic. Page loads always try the network first, so a new deploy is picked up on the
 * next visit exactly as it is without a service worker. Only hashed /assets/ files (immutable) are cached. */
const CACHE = "m2m-static-v2"; // bump when offline.html changes, so installed apps fetch it again
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([OFFLINE_URL, "/icon-192.png"])).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("m2m-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // API, Jitsi, analytics: not ours to cache

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error()),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data?.json() ?? {};
  } catch {
    message = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Meet to Manage", {
      body: message.body || "",
      icon: "/icon-192.png",
      tag: message.tag || undefined,
      data: { url: message.url },
    }),
  );
  self.navigator.setAppBadge?.().catch(() => {});
});

// Tapping a notification opens its page. A window that is in a live class is never navigated away.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/login";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const idle = windows.find((w) => !/\/(live|classroom|join|meet|guest-join)(\/|$)/.test(new URL(w.url).pathname));
      if (!idle) return self.clients.openWindow(url);
      idle.postMessage({ type: "open", url });
      return idle.focus();
    }),
  );
});
