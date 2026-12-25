// La pendenza del telefono si legge dalle righe della stanza? Stanze disegnate, senza fotocamera.
import test from "node:test";
import assert from "node:assert/strict";
import { verticale } from "../web/verticale.js";
import { corpo, piatta } from "./corpo.mjs";

const GRADI = Math.PI / 180;
let seme = 1;
const caso = () => (seme = (seme * 16807) % 2147483647) / 2147483647;

/** Foto in grigio di una parete vista da un telefono inclinato di "storto" gradi. muro(u, v) da' la luce in ogni punto: u verso destra, v verso
 *  l'alto, in altezze di foto dal centro. ventaglio: di quanti gradi si aprono le verticali per ogni altezza di foto verso il lato. */
function foto(muro, { storto = 0, ventaglio = 0, w = 135, h = 240 } = {}) {
  const g = new Uint8Array(w * h), c = Math.cos(storto * GRADI), s = Math.sin(storto * GRADI), PARTI = [-0.375, -0.125, 0.125, 0.375];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let luce = 0;
    for (const a of PARTI) for (const b of PARTI) { // piu' campioni per pixel: gli orli sfumano come in una foto vera
      const X = (x + a - w / 2) / h, Y = (h / 2 - y - b) / h, v = c * Y + s * X, u = (c * X - s * Y) / (1 + ventaglio * GRADI * v);
      luce += muro(u, v) / 16;
    }
    g[y * w + x] = Math.max(0, Math.min(255, luce + (caso() - 0.5) * 8));
  }
  return [g, w, h];
}
const tra = (x, a, b) => x > a && x < b;
/** Una porta a sinistra, una finestra a destra e il pavimento. */
const STANZA = (u, v) => {
  if (v < -0.32) return 90;
  if (tra(u, -0.25, -0.12) && v < 0.3) return tra(u, -0.235, -0.135) && v < 0.28 ? 150 : 110;
  if (tra(u, 0.13, 0.27) && tra(v, -0.02, 0.35)) return tra(u, 0.145, 0.195) || tra(u, 0.205, 0.255) ? 225 : 120;
  return 185;
};
/** Assi del pavimento che corrono verso il fondo: a ventaglio, ma non sono verticali. */
const ASSI = (u, v) => (v > -0.12 ? 185 : Math.floor((u / (0.02 - v)) * 6) % 2 ? 100 : 135);
const SBIECO = (u, v) => (tra(u - v * Math.tan(9 * GRADI), 0.18, 0.21) ? 60 : 185); // un'asse appoggiata al muro
const persona = (w, h, sposta = 0) => piatta(corpo(), w / h).map((p) => ({ ...p, x: p.x + (sposta * h) / w }));

test("porta e finestra: la pendenza torna entro 1 grado, anche se il corpo la legge sbagliata di 5", () => {
  for (const storto of [-15, -10, -5, 0, 5, 10, 15]) for (const ventaglio of [-12, 0, 12]) for (const sbaglia of [-5, 0, 5]) {
    const [g, w, h] = foto(STANZA, { storto, ventaglio }), letti = verticale(g, w, h, persona(w, h), storto + sbaglia);
    assert.ok(letti !== null && Math.abs(letti - storto) < 1, `telefono ${storto}, ventaglio ${ventaglio}, corpo ${storto + sbaglia}: letti ${letti}`);
  }
});

test("chi sta di lato: vale la verticale dove sta lui, non quella al centro della foto", () => {
  for (const sposta of [-0.1, 0.1]) {
    const [g, w, h] = foto(STANZA, { ventaglio: 15, w: 240, h: 240 }), letti = verticale(g, w, h, persona(w, h, sposta), 0);
    assert.ok(Math.abs(letti - 15 * sposta) < 0.8, `persona a ${sposta}: letti ${letti}, giusti ${15 * sposta}`);
  }
});

test("niente verticali chiare: non risponde", () => {
  const macchie = Array.from({ length: 160 }, () => [caso() - 0.5, caso() - 0.5, 0.01 + caso() * 0.05, 40 + caso() * 180]);
  const foglie = (u, v) => macchie.findLast(([a, b, r]) => (u - a) ** 2 + (v - b) ** 2 < r * r)?.[3] ?? 120;
  for (const [nome, muro] of Object.entries({ "muro vuoto": () => 150, foglie, "assi del pavimento": ASSI, "asse di sbieco": SBIECO })) {
    for (const atteso of [-4, 0, 4]) {
      const [g, w, h] = foto(muro);
      assert.equal(verticale(g, w, h, persona(w, h), atteso), null, `${nome}, corpo ${atteso}`);
    }
  }
});
