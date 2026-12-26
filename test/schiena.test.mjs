// La schiena curva si riconosce dal contorno della sagoma? Sagome disegnate, senza MediaPipe.
import test from "node:test";
import assert from "node:assert/strict";
import { contorno, misura } from "../web/sagoma.js";
import { SquatEngine } from "../web/engine.js";
import { corpo, discesa, piatta, IN_PIEDI } from "./corpo.mjs";

/** Busto inclinato con una gobba alta "gobba" busti e uno zaino profondo "zaino"; restituisce la misura della schiena, o null se non si vede. */
function schiena({ gobba = 0, zaino = 0, sinistra = true, inclina = 35, w = 720, h = 1280, lunga = 300 } = {}) {
  const verso = sinistra ? -1 : 1, r = (inclina * Math.PI) / 180;
  const anca = [w / 2, h * 0.6], spalla = [anca[0] + verso * lunga * Math.sin(r), anca[1] - lunga * Math.cos(r)];
  const u = [(anca[0] - spalla[0]) / lunga, (anca[1] - spalla[1]) / lunga];
  const n = u[1] > 0 === sinistra ? [u[1], -u[0]] : [-u[1], u[0]]; // verso la schiena
  const maschera = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - spalla[0], dy = y - spalla[1], k = (dx * u[0] + dy * u[1]) / lunga, d = (dx * n[0] + dy * n[1]) / lunga;
      const arco = k > 0.1 && k < 0.8 ? gobba * (1 - ((k - 0.45) / 0.35) ** 2) : 0;
      if (k > -0.3 && k < 1.4 && d > -0.25 && d < 0.25 + (zaino && k > 0.2 && k < 0.6 ? zaino : arco)) maschera[y * w + x] = 1;
    }
  }
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
  for (const i of [11, 12]) lm[i] = { x: spalla[0] / w, y: spalla[1] / h };
  for (const i of [23, 24]) lm[i] = { x: anca[0] / w, y: anca[1] / h };
  for (const i of [0, 31, 32]) lm[i] = { x: 0.5 + verso * 0.05, y: 0.2 }; // naso e punte dicono da che parte guarda
  const bordo = contorno(maschera, w, h, lm);
  return bordo && misura(bordo);
}

test("schiena dritta, curva e inarcata, da entrambi i lati e a ogni inclinazione", () => {
  for (const sinistra of [true, false]) {
    for (const inclina of [0, 20, 45, 60]) {
      assert.ok(Math.abs(schiena({ sinistra, inclina }).sporge) < 0.004, "dritta");
      assert.ok(schiena({ gobba: 0.08, sinistra, inclina }).sporge > 0.05, "curva");
      assert.ok(schiena({ gobba: -0.05, sinistra, inclina }).sporge < -0.02, "inarcata");
    }
  }
});
test("persona troppo lontana: nessun giudizio", () => assert.equal(schiena({ lunga: 30 }), null));
test("uno zaino non e' una schiena: il contorno non si legge", () => {
  for (const sinistra of [true, false]) for (const inclina of [0, 45]) assert.equal(schiena({ zaino: 0.15, sinistra, inclina }), null);
});
test("lo spessore e' la distanza dal busto, uguale dai due lati", () => {
  for (const sinistra of [true, false]) assert.ok(Math.abs(schiena({ sinistra }).spessore - 0.25) < 0.01);
});

const CURVA = (q) => ({ sporge: 0.025, spessore: 0.284 + 0.07 * q });
/** Esiti di un allenamento. dorso(q, t): misura della schiena quando si e' scesi di q (0 = in piedi, 1 = in basso). */
function esitoCon(dorso, ruota = 90) {
  const righe = [], motore = new SquatEngine({ salva: (r) => righe.push(r) });
  for (let i = 0; i < 30 * 10; i++) {
    const t = i / 30, punti = corpo({ ruota, ginocchio: IN_PIEDI - 92 * discesa(t) });
    motore.update(t, punti, piatta(punti), 1, dorso(discesa(t), t));
  }
  assert.ok(righe.length >= 2);
  return [...new Set(righe.map((r) => r.esito))].join(", ");
}
test("la schiena curva si segnala solo di profilo", () => {
  assert.equal(esitoCon(CURVA), "SCHIENA CURVA");
  assert.equal(esitoCon(() => ({ sporge: 0, spessore: 0.25 })), "SQUAT PERFETTO");
  assert.equal(esitoCon(CURVA, 0), "SQUAT PERFETTO");
});
// Numeri presi dai video veri e dai personaggi 3D vestiti
test("maglia larga su una schiena dritta: non giudicata, non curva", () => {
  assert.equal(esitoCon((q) => ({ sporge: 0.021, spessore: 0.318 + 0.03 * q })), "NESSUN ERRORE", "lontana dal busto gia' in piedi");
  assert.equal(esitoCon((q) => ({ sporge: 0.06, spessore: 0.357 + 0.073 * q })), "NESSUN ERRORE", "si gonfia scendendo");
  assert.equal(esitoCon((q) => ({ sporge: 0.031, spessore: q < 0.15 ? 0.21 : 0.383 })), "NESSUN ERRORE", "si gonfia troppo per essere la schiena");
});
test("chi sta gia' curvo in piedi non viene perdonato", () => {
  assert.equal(esitoCon((q) => ({ sporge: 0.021 + 0.01 * q, spessore: 0.299 + 0.07 * q })), "SCHIENA CURVA");
});
test("persona robusta con la schiena dritta: resta perfetto", () => {
  assert.equal(esitoCon(() => ({ sporge: 0, spessore: 0.5 })), "SQUAT PERFETTO");
});
test("schiena non letta durante la calibrazione: il riferimento si prende dopo, da fermi", () => {
  assert.equal(esitoCon((q, t) => (t < 2.3 ? null : CURVA(q))), "SCHIENA CURVA");
});
