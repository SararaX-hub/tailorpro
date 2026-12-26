// TailorPro service worker: lets the app open with no internet.
// Bump CACHE_VERSION whenever you publish a new version of the app.
const CACHE_VERSION = "nyuzihouse-v29";

const CORE_FILES = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(CORE_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    fetch(request).then(
      response => { clearTimeout(timer); resolve(response); },
      error => { clearTimeout(timer); reject(error); }
    );
  });
}

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // The app page: use the internet when it's good (so updates arrive),
  // fall back to the saved copy when it's slow or offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetchWithTimeout(request, 15000)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then(cache => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html").then(saved => saved || fetch(request)))
    );
    return;
  }

  // Icons, manifest and the splash font: saved copy first, refreshed in the background.
  const isOurs = url.origin === self.location.origin;
  const isFont = url.hostname.endsWith("googleapis.com") || url.hostname.endsWith("gstatic.com");

  if (isOurs || isFont) {
    event.respondWith(
      caches.match(request).then(saved => {
        const refresh = fetch(request)
          .then(response => {
            if (response && (response.ok || response.type === "opaque")) {
              const copy = response.clone();
              caches.open(CACHE_VERSION).then(cache => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => saved);
        return saved || refresh;
      })
    );
  }
});

/* ---------- Push alerts ---------- */

// A push arrived: show it. (Phones expect every push to show something; if the app is open and in view, it is shown quietly.)
self.addEventListener("push", event => {

  let data = {};

  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: "Nyuzi House", body: event.data ? event.data.text() : "" }; }

  event.waitUntil((async () => {

    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const inView = windows.some(w => w.visibilityState === "visible" && w.focused);

    await self.registration.showNotification(data.title || "Nyuzi House", {
      body: data.body || "",
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      tag: data.tag || undefined,
      renotify: !!data.tag && !inView,
      silent: inView,
      data: { room: data.room || null },
    });

  })());

});

// Tapping it opens the app on that conversation
self.addEventListener("notificationclick", event => {

  event.notification.close();

  const room = event.notification.data && event.notification.data.room;

  event.waitUntil((async () => {

    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });

    if (windows.length) {
      const w = windows.find(x => x.visibilityState === "visible") || windows[0];
      await w.focus();
      if (room) w.postMessage({ type: "open-room", room });
      return;
    }

    await self.clients.openWindow(room ? "./?room=" + encodeURIComponent(room) : "./");

  })());

});
