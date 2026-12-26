// App: prima la rete, poi la cache (gli aggiornamenti arrivano subito, offline funziona).
// MediaPipe e i suoi modelli: indirizzi con versione fissa, quindi prima la cache.
const APP = "squat-app-v24", MODELLI = "squat-modelli-v1";
const FILE = ["./", "style.css", "app.js", "engine.js", "voce.js", "vetro.js", "persona.js", "identita.js", "obiettivo.js", "modelli.js", "scheletro.js", "sagoma.js", "verticale.js", "controlli.js", "ritmo.js", "limiti.js", "prova.js", "raccolta.js", "manifest.webmanifest",
  "fonts/sofia.woff2", "icons/icon-192.png",
  "voci/serena.mp3", "voci/serena.json", "voci/serena-guida.mp3", "voci/serena-guida.json",
  "voci/serena-correzioni.mp3", "voci/serena-correzioni.json", "voci/serena-ritmo.mp3", "voci/serena-ritmo.json",
  "voci/serena-prova.mp3", "voci/serena-prova.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(APP).then((c) => c.addAll(FILE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== APP && k !== MODELLI).map((k) => caches.delete(k))))
    .then(togliVecchi)
    .then(() => self.clients.claim()));
});

/** Il vecchio modello della schiena non serve piu': libera circa 27 MB sul telefono. */
async function togliVecchi() {
  const c = await caches.open(MODELLI);
  const vecchi = (await c.keys()).filter(({ url }) => url.startsWith(`${location.origin}/`) || url.includes("/onnxruntime-web@"));
  await Promise.all(vecchi.map((r) => c.delete(r)));
}

async function primaCache(url) {
  const c = await caches.open(MODELLI);
  const salvata = await c.match(url);
  if (salvata) return salvata;
  const r = await fetch(url, { mode: "cors", credentials: "omit" });
  if (r.ok) c.put(url, r.clone()).catch(() => {}); // spazio esaurito: si continua senza cache
  return r;
}
async function primaRete(req) {
  const c = await caches.open(APP);
  try {
    const r = await fetch(req);
    if (r.ok) c.put(req, r.clone()).catch(() => {});
    return r;
  } catch (e) {
    const salvata = await c.match(req, { ignoreSearch: true });
    if (salvata) return salvata;
    throw e;
  }
}
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (u.origin === location.origin) e.respondWith(primaRete(e.request));
  else if (u.href.startsWith("https://cdn.jsdelivr.net/npm/@mediapipe/") ||
           u.href.startsWith("https://storage.googleapis.com/mediapipe-models/")) e.respondWith(primaCache(u.href));
});
