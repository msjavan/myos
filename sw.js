const cacheName = "dana-mobile-v10";
const files = ["./", "./index.html", "./style.css", "./courtyard.svg", "./app.js", "./vault.js", "./manifest.webmanifest", "./icon.png", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(file => new Request(file, {cache:"reload"}))))));
self.addEventListener("message", event => {
  if (event.data?.type === "APPLY_UPDATE") event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith("dana-mobile-") && key !== cacheName).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.match(event.request, {cacheName}).then(cached => cached || fetch(event.request).catch(error => {
    if (event.request.mode === "navigate") return caches.match("./index.html", {cacheName});
    throw error;
  })));
});
