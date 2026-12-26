// Il disegno sul video non deve lampeggiare, nemmeno quando con poca luce la posa va e viene.
import test from "node:test";
import assert from "node:assert/strict";
import { Scheletro } from "../web/scheletro.js";
import { corpo, piatta } from "./corpo.mjs";

/** Disegna 6 secondi su una tela finta, 30 volte al secondo. scena(t): { vis, posa, seguita }. Restituisce quanto si vede il disegno ogni volta. */
function guarda(scena) {
  let visto = 0;
  const ctx = { globalAlpha: 1, clearRect() { visto = 0; }, beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, arc() {}, fill() { visto += this.globalAlpha; } };
  const s = new Scheletro({ width: 540, height: 960, getContext: () => ctx }), luci = [];
  for (let i = 0; i < 180; i++) {
    const t = i / 30, { vis = 0.95, posa = true, seguita = true } = scena(t), lm = piatta(corpo({ ruota: 0 })).map((p) => ({ ...p, visibility: vis }));
    s.aggiornaVista(t, { profilo: false, lato: 0, rotazione: 0, accovacciato: false });
    s.disegna(t, posa ? lm : null, seguita, 0, { curva: () => null });
    luci.push(visto / 12); // 12 punti: 1 = tutto acceso
  }
  return luci;
}
const salto = (luci) => Math.max(...luci.slice(1).map((v, i) => Math.abs(v - luci[i])));

test("con poca luce la visibilita' balla intorno alla soglia: il disegno resta acceso", () => {
  const luci = guarda((t) => ({ vis: t < 1 ? 0.9 : 0.5 + 0.15 * Math.sin(t * 9) }));
  assert.ok(Math.min(...luci.slice(30)) > 0.999);
});

test("posa persa per meno di un secondo: il disegno resta acceso", () => {
  assert.ok(Math.min(...guarda((t) => ({ posa: t < 1 || t % 1.5 > 0.8 })).slice(30)) > 0.999);
});

test("quando sparisce o appare lo fa piano, e chi non e' seguito non si vede", () => {
  const via = guarda((t) => ({ posa: t < 1 || t > 4 })), altro = guarda((t) => ({ seguita: t > 1 && t < 3 }));
  assert.ok(salto(via) < 0.2 && salto(altro) < 0.2);
  assert.deepEqual([via[29], via[90], via[179]], [1, 0, 1]);
  assert.deepEqual([altro[29], altro[80], altro[179]], [0, 1, 0]);
});
