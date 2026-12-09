const cacheName = "dana-mobile-v8";
const files = ["./", "./index.html", "./style.css", "./courtyard.svg", "./app.js", "./vault.js", "./manifest.webmanifest", "./icon.png", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files))));
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("dana-mobile-") && key !== cacheName).map(key => caches.delete(key))))));
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).catch(error => {
    if (event.request.mode === "navigate") return caches.match("./index.html");
    throw error;
  })));
});
