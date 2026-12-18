// Funcionamiento sin conexión. Al publicar cambios, sube el número de versión.
const CACHE = "toma-pv-v9";
const ASSETS = [
  "./", "index.html", "app.js", "ayuda.html", "seguridad.html",
  "ayuda/1-inicio.jpg", "ayuda/3-lista.jpg", "ayuda/4-ficha.jpg", "ayuda/5-cronometro.jpg", "ayuda/6-tiempos.jpg", "ayuda/7-motor.jpg", "ayuda/8-avisos.jpg", "ayuda/9-exportar.jpg", "manifest.webmanifest", "vendor/xlsx.full.min.js",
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
      const fallback = () => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("index.html")).then((r) => { if (!done) { done = true; resolve(r || Response.error()); } });
      const t = setTimeout(fallback, 3000);
      fetch(req).then((res) => {
        clearTimeout(t);
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req.url.split("#")[0].split("?")[0], copy)); }
        if (!done) { done = true; resolve(res); }
      }).catch(() => { clearTimeout(t); fallback(); });
    }));
    return;
  }
  // app.js y la guía: primero la red (para que los cambios lleguen ya); sin cobertura, la copia guardada.
  const path = new URL(req.url).pathname;
  if (/\/(app\.js|ayuda\.html|seguridad\.html)$/.test(path)) {
    e.respondWith(fetch(req).then((res) => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then((k) => k.put(req, c)); } return res; }).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
