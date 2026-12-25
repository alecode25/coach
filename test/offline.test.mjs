// Senza rete funziona? sw.js deve salvare ogni file che serve ad aprire l'app, e cambiare versione quando cambiano.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { allenatiDavantiAlMuro, apri } from "./chrome.mjs";

const WEB = new URL("../web/", import.meta.url), leggi = (f) => readFileSync(new URL(f, WEB), "utf8");
const sw = leggi("sw.js"), salvati = [...sw.match(/const FILE = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const versione = (testo) => testo.match(/APP = "([^"]+)"/)?.[1];

test("ogni file elencato in sw.js esiste: ne basta uno mancante e non si salva niente", () => {
  assert.deepEqual(salvati.filter((f) => !existsSync(new URL(f === "./" ? "index.html" : f, WEB))), []);
});

test("ogni file che serve ad aprire l'app e' elencato in sw.js", () => {
  const servono = new Set(["./"]), pagina = leggi("index.html");
  const aggiungi = (f) => {
    if (servono.has(f)) return;
    servono.add(f);
    if (f.endsWith(".js")) for (const [, m] of leggi(f).matchAll(/^(?:import|export)\b[^"]*"\.\/([^"]+)"/gm)) aggiungi(m);
    if (f.endsWith(".css")) for (const [, m] of leggi(f).matchAll(/url\(["']?([^"')]+)/g)) if (!m.startsWith("data:")) aggiungi(m);
  };
  for (const [tag, f] of pagina.matchAll(/<(?:script|link)[^>]*?(?:src|href)="([^":]+)"[^>]*>/g)) {
    if (!tag.includes("apple-touch-icon")) aggiungi(f); // la usa solo iOS quando installa, con la rete
  }
  assert.ok(servono.size > 12, "il controllo non trova piu' i file della pagina");
  assert.deepEqual([...servono].filter((f) => !salvati.includes(f)), []);
});

test("se cambia un file di web/ cambia anche la versione della cache", (t) => {
  const git = (...a) => execFileSync("git", a, { cwd: fileURLToPath(new URL("..", WEB)), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const base = process.env.BASE || "origin/main";
  let partenza;
  try { partenza = git("merge-base", base, "HEAD").trim(); } catch { /* ramo di arrivo sconosciuto */ }
  if (!partenza) return process.env.CI ? assert.fail(`non trovo ${base}`) : t.skip(`non trovo ${base}`);
  const cambiati = git("diff", "--name-only", partenza, "--", "web").split("\n").filter((f) => f && f !== "web/sw.js");
  if (!cambiati.length) return;
  assert.notEqual(versione(sw), versione(git("show", `${partenza}:web/sw.js`)), `in web/sw.js aumenta il numero di APP: sono cambiati ${cambiati.join(", ")}`);
});

/** sw.js salva i modelli mentre l'app li sta gia' usando: spegnere la rete a meta' ne fa perdere uno. */
async function modelliSalvati(pagina) {
  await pagina.waitForFunction(async () => {
    const chiesti = performance.getEntriesByType("resource").map((r) => r.name).filter((u) => /@mediapipe|mediapipe-models/.test(u));
    const ultimo = chiesti.some((u) => u.endsWith(".tflite")); // il rilevatore si scarica dopo la posa
    return ultimo && (await Promise.all(chiesti.map((u) => caches.match(u)))).every(Boolean);
  }, { timeout: 30000, polling: 200 }).catch(() => assert.fail("sw.js non ha salvato tutti i modelli"));
}

test("spenta la rete, l'app si riapre e l'allenamento parte", async () => {
  const { pagina, url, errori, spegniRete, chiudi } = await apri();
  try {
    await pagina.goto(url);
    await allenatiDavantiAlMuro(pagina); // il primo allenamento salva i modelli
    await modelliSalvati(pagina);
    // Chrome tiene i modelli anche nella sua cache, che un telefono puo' svuotare: deve bastare quella di sw.js
    await (await pagina.createCDPSession()).send("Network.clearBrowserCache");
    await spegniRete();
    await pagina.setOfflineMode(true);
    await pagina.reload();
    await allenatiDavantiAlMuro(pagina);
    assert.deepEqual(errori, []);
  } finally { await chiudi(); }
});
