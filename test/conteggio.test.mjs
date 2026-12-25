// Il motore conta e giudica? Corpi finti, senza fotocamera ne' MediaPipe.
import test from "node:test";
import assert from "node:assert/strict";
import { SquatEngine } from "../web/engine.js";
import { corpo, discesa, piatta, IN_PIEDI } from "./corpo.mjs";

const squat = (angolo) => (q) => ({ ginocchio: IN_PIEDI - (IN_PIEDI - angolo) * q });
const PIEDE = (q) => ({ altro: IN_PIEDI - 100 * q, gesto: "piede" }), GINOCCHIO = (q) => ({ altro: IN_PIEDI - 82 * q, gesto: "ginocchio" });

/** Allenamento di 16 secondi: 4 ripetizioni complete. Restituisce le righe salvate. */
function allena(gesto, { ruota = 90, fermo = 3, aspect = 1, storto = 0, immagine, opzioni = {}, ogni = () => {} } = {}) {
  const righe = [], motore = new SquatEngine({ salva: (r) => righe.push(r), ...opzioni }), gradi = (t) => (typeof storto === "function" ? storto(t) : storto);
  for (let i = 0; i < 30 * 16; i++) {
    const t = i / 30, punti = gira(corpo({ ruota, ...gesto(discesa(t, fermo)) }), gradi(t));
    motore.update(t, punti, immagine ? immagine(punti, aspect) : piatta(punti, aspect), aspect);
    ogni(motore, t);
  }
  return righe;
}
/** Il mondo visto da un telefono storto: ruotano sia l'immagine sia i punti nello spazio. */
function gira(punti, gradi) {
  const c = Math.cos((gradi * Math.PI) / 180), s = Math.sin((gradi * Math.PI) / 180);
  return punti.map((p) => ({ ...p, x: c * p.x - s * p.y, y: s * p.x + c * p.y }));
}
const esiti = (righe) => [...new Set(righe.map((r) => r.esito))].join(", ");

/** Una fotocamera vera ad altezza h e distanza d (metri), puntata sul corpo e con punti che tremano. */
function fotocamera(h, d) {
  let seme = 1;
  const trema = () => { seme = (seme * 16807) % 2147483647; return (seme / 2147483647 - 0.5) * 0.004; };
  const a = Math.atan2(h - 0.85, d), c = Math.cos(a), s = Math.sin(a);
  return (punti, aspect) => punti.map((p) => {
    const y = h + p.y, z = d + p.z, fondo = y * s + z * c;
    return { x: 0.5 + (p.x / fondo) * (0.75 / aspect) + trema(), y: 0.5 + ((y * c - z * s) / fondo) * 0.75 + trema(), visibility: p.visibility };
  });
}

for (const [vista, ruota] of [["di fronte", 0], ["di profilo", 90]]) {
  test(`${vista}: quattro squat, tutti perfetti`, () => {
    const righe = allena(squat(80), { ruota });
    assert.equal(righe.length, 4);
    assert.equal(esiti(righe), "SQUAT PERFETTO");
    assert.deepEqual(righe.map((r) => r.rep), [1, 2, 3, 4]);
  });
  test(`${vista}: alzare un piede o un ginocchio non conta`, () => {
    for (const gesto of [PIEDE, GINOCCHIO]) assert.equal(allena(gesto, { ruota }).length, 0);
  });
  test(`${vista}: chi parte subito, senza aspettare la calibrazione, non perde ripetizioni`, () => {
    assert.ok(allena(squat(80), { ruota, fermo: 0.5 }).length >= 4);
  });
  test(`${vista}: telefono storto fino a 15 gradi, stesso conto e stesso giudizio`, () => {
    // Busto vicino al limite, appena dentro e appena fuori: pochi gradi non corretti cambierebbero l'esito
    for (const [schiena, esito] of [[42, "SQUAT PERFETTO"], [52, "SCHIENA TROPPO INCLINATA"]]) {
      for (const storto of [-15, -10, -5, 0, 5, 10, 15]) {
        const righe = allena((q) => ({ ...squat(80)(q), schiena: 4 + (schiena - 4) * q }), { ruota, storto });
        assert.equal(righe.length, 4, `telefono ${storto}, schiena ${schiena}`);
        assert.equal(esiti(righe), esito, `telefono ${storto}, schiena ${schiena}`);
      }
    }
  });
}

test("squat poco profondo: contato ma segnalato, e il parallelo chiede di piu'", () => {
  assert.equal(esiti(allena(squat(122))), "POCO PROFONDO");
  assert.equal(esiti(allena(squat(105))), "SQUAT PERFETTO");
  assert.equal(esiti(allena(squat(105), { opzioni: { profondita: "parallelo" } })), "POCO PROFONDO");
});

test("testa bassa: segnalata di profilo", () => {
  assert.equal(esiti(allena((q) => ({ ...squat(80)(q), testa: 50 * q }))), "TESTA TROPPO BASSA");
});

test("ginocchia in dentro: segnalate di fronte, tutte e due o una sola", () => {
  const con = (sinistro, destro) => allena((q) => ({ ...squat(80)(q), ginocchia: [sinistro * q, destro * q] }), { ruota: 0 });
  assert.equal(esiti(con(-0.05, 0.05)), "GINOCCHIA IN DENTRO");
  assert.equal(esiti(con(0.1, -0.1)), "SQUAT PERFETTO", "in fuori va bene");
  const unoSolo = con(0.13, 0.16); // la distanza tra le ginocchia resta quasi uguale: si vede solo guardandole una per una
  assert.equal(esiti(unoSolo), "GINOCCHIA IN DENTRO");
  assert.ok(unoSolo.every((r) => r.ginocchio_lato === "destro"));
});

test("girarsi in piedi, da fronte a profilo e ritorno, non conta", () => {
  assert.equal(allena((q) => ({ ruota: 90 * q })).length, 0);
});

test("telefono troppo storto: avvisa e non conta, poi riparte da solo", () => {
  let avvisi = 0;
  assert.equal(allena(squat(80), { storto: 35, ogni: (m) => { avvisi += m.storto; } }).length, 0);
  assert.ok(avvisi > 100);
  assert.ok(allena(squat(80), { storto: (t) => (t < 6 ? 35 : 5) }).length >= 2);
});

test("fotocamera bassa o alta, vicina o lontana, da ogni lato: nessuno squat perso, nessuno inventato", () => {
  const sbagli = [];
  for (const h of [0.1, 1, 1.6]) {
    for (const d of [1.5, 3.5]) {
      for (const ruota of [0, 25, 70, 90]) {
        const come = { ruota, aspect: 16 / 9, immagine: fotocamera(h, d) }, dove = `altezza ${h}, distanza ${d}, ruotato ${ruota}`;
        for (const angolo of [60, 80, 105, 122]) if (allena(squat(angolo), come).length < 4) sbagli.push(`perso: ${dove}, ginocchio ${angolo}`);
        for (const gesto of [PIEDE, GINOCCHIO]) if (allena(gesto, come).length) sbagli.push(`inventato: ${dove}`);
      }
    }
  }
  assert.deepEqual(sbagli, []);
});
