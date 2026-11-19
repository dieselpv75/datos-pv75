// Funcionamiento sin conexión. Al publicar cambios, sube el número de versión.
const CACHE = "toma-pv-v2";
const ASSETS = [
  "./", "index.html", "app.js", "manifest.webmanifest", "vendor/xlsx.full.min.js",
  "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png",
  "fonts/barlow-latin-400-normal.woff2", "fonts/barlow-latin-500-normal.woff2",
  "fonts/barlow-condensed-latin-600-normal.woff2", "fonts/barlow-condensed-latin-700-normal.woff2",
  "fonts/ibm-plex-mono-latin-400-normal.woff2", "fonts/ibm-plex-mono-latin-500-normal.woff2"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") {
    // Página: intenta la red (para recibir actualizaciones) y, sin cobertura en 3 s, usa la copia guardada.
    e.respondWith(new Promise((resolve) => {
      let done = false;
      const fallback = () => caches.match("index.html").then((r) => { if (!done) { done = true; resolve(r || Response.error()); } });
      const t = setTimeout(fallback, 3000);
      fetch(req).then((res) => {
        clearTimeout(t);
        if (res.ok) caches.open(CACHE).then((c) => c.put("index.html", res.clone()));
        if (!done) { done = true; resolve(res); }
      }).catch(() => { clearTimeout(t); fallback(); });
    }));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
