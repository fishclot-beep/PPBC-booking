const CACHE_NAME = "ppbc-static-v1";
const OFFLINE_PAGE = "/offline.html";
self.addEventListener("install", (event) => { event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add(OFFLINE_PAGE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (event) => { event.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", (event) => { if (event.request.method !== "GET") return; const url = new URL(event.request.url); if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return; if (event.request.mode === "navigate") { event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_PAGE))); return; } if (!url.pathname.startsWith("/_next/static/")) return; event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request).then((response) => { if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(event.request, response.clone())); return response; }))); });
