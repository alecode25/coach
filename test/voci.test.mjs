// Ogni clip usata nel codice esiste per tutte le voci registrate, e sta dentro il suo mp3?
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const WEB = new URL("../web/", import.meta.url), leggi = (f) => readFileSync(new URL(f, WEB), "utf8");
const app = leggi("app.js"), motore = leggi("engine.js"), voce = leggi("voce.js");
const nomi = (testo, regola) => [...testo.matchAll(regola)].map((m) => m[1]);
function blocco(testo, nome) {
  const trovato = testo.match(new RegExp(`const ${nome} = \\{([\\s\\S]*?)\\n\\}`));
  assert.ok(trovato, `${nome} non c'e' piu': aggiorna questo controllo`);
  return trovato[1];
}

const usate = new Set([
  ...nomi(app + motore, /["`)],\s*\["([a-z]\w*)"\]/g),       // parla("Frase", ["clip"])
  ...nomi(blocco(app, "FRASI_PERCORSO"), /,\s*"(\w+)"\]/g), // ["Frase", "clip"]
  ...nomi(blocco(motore, "CLIP_ERRORI"), /:\s*"(\w+)"/g),
  ...Array.from({ length: 50 }, (_, i) => `n${i + 1}`),
  ...nomi(blocco(app, "MOTIVI"), /,\s*"(\w+)"\]/g),
  "perfetto1", "perfetto2", "perfetto3", "piano", "cinque", "rifai",
]);
const VOCI = JSON.parse(voce.match(/VOCI = (\[.*?\])/)[1]).filter((v) => v !== "dispositivo");
const RACCOLTE = ["", "-guida", "-correzioni", "-ritmo", "-prova"];

test("il controllo trova le clip nel codice", () => {
  for (const c of ["posizione", "via", "storto", "recupera", "schiena", "riparti", "piccolo", "difronte", "dilato", "diversi", "provafatta"]) assert.ok(usate.has(c), c);
  for (const r of RACCOLTE.slice(1)) assert.ok(voce.includes(`\${nome}${r}\``), `${r} non e' piu' tra le raccolte`);
});

/** Secondi di un mp3 a bitrate costante, dal primo blocco che si trova. */
function durata(mp3) {
  let i = 0;
  while (i < mp3.length - 4 && !(mp3[i] === 0xff && (mp3[i + 1] & 0xe0) === 0xe0)) i++;
  const mpeg1 = ((mp3[i + 1] >> 3) & 3) === 3, k = mp3[i + 2] >> 4;
  const kbps = (mpeg1 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160])[k];
  return ((mp3.length - i) * 8) / (kbps * 1000);
}

for (const v of VOCI) {
  test(`${v}: ha tutte le clip`, () => {
    const presenti = new Set(RACCOLTE.flatMap((r) => Object.keys(JSON.parse(leggi(`voci/${v}${r}.json`)))));
    assert.deepEqual([...usate].filter((c) => !presenti.has(c)), []);
  });
  test(`${v}: gli intervalli stanno dentro gli mp3`, () => {
    for (const r of RACCOLTE) {
      const lungo = durata(readFileSync(new URL(`voci/${v}${r}.mp3`, WEB)));
      let fine = 0;
      for (const [clip, [inizio, dura]] of Object.entries(JSON.parse(leggi(`voci/${v}${r}.json`)))) {
        assert.ok(dura > 0.2 && inizio >= fine, `${v}${r}: ${clip} si sovrappone`);
        fine = inizio + dura;
      }
      assert.ok(fine <= lungo && fine > lungo - 2, `${v}${r}: le clip finiscono a ${fine.toFixed(1)} s, l'mp3 a ${lungo.toFixed(1)} s`);
    }
  });
}
