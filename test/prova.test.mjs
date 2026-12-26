// Squat di prova e limiti su misura: corpi finti, senza fotocamera.
import test from "node:test";
import assert from "node:assert/strict";
import { SquatEngine } from "../web/engine.js";
import { MISURE, PROFONDITA, giudica, limitiPer } from "../web/limiti.js";
import { QUANTI, togliDiverso, valuta } from "../web/prova.js";
import { corpo, discesa, piatta, IN_PIEDI } from "./corpo.mjs";

/** Una ripetizione dopo l'altra, una per ogni posa: posa(q) con q = quanto si e' scesi. Restituisce righe, misure e in quali suona il segnale. */
function allena(pose, { ruota = 0, ...opzioni } = {}) {
  const righe = [], misure = [], suoni = [];
  const motore = new SquatEngine({ ...opzioni, salva: (r, m) => { righe.push(r); misure.push(m); }, arrivato: () => suoni.push(righe.length + 1) });
  for (let i = 0; i < 30 * (3 + 3 * pose.length); i++) {
    const t = i / 30, punti = corpo({ ruota, ...pose[Math.max(0, Math.floor((t - 3) / 3))](discesa(t)) });
    motore.update(t, punti, piatta(punti), 1, { sporge: 0, spessore: 0.25 });
  }
  assert.equal(righe.length, pose.length);
  return { esiti: righe.map((r) => r.esito), misure, suoni };
}
const fino = (angolo, altro = {}) => (q) => ({ ginocchio: IN_PIEDI - (IN_PIEDI - angolo) * q, ...Object.fromEntries(Object.entries(altro).map(([k, v]) => [k, 4 + (v - 4) * q])) });
const prova = (pose, { ruota = 0, profondita = "mezzo" } = {}) => valuta(allena(pose, { ruota, profondita }).misure, ruota ? "profilo" : "fronte", profondita);
const cinque = (posa) => Array(QUANTI).fill(posa);

test("chi scende poco perche' e' fatto cosi': senza prova e' poco profondo, dopo la prova no; se scende ancora meno si'", () => {
  for (const [profondita, ruota, suo, meno] of [["mezzo", 0, 108, 122], ["parallelo", 0, 98, 112], ["mezzo", 90, 112, 128], ["parallelo", 90, 105, 118]]) {
    const dove = `${profondita}, ruotato ${ruota}`, { misure } = prova(cinque(fino(suo)), { ruota, profondita });
    assert.ok(misure, dove);
    const limiti = limitiPer(profondita, { [ruota ? "profilo" : "fronte"]: { profondita, misure } });
    assert.deepEqual(allena([fino(suo)], { ruota, profondita }).esiti, ["POCO PROFONDO"], dove);
    const { esiti, suoni } = allena([fino(suo), fino(meno)], { ruota, profondita, limiti });
    assert.deepEqual(esiti, ["SQUAT PERFETTO", "POCO PROFONDO"], dove);
    assert.deepEqual(suoni, [1], `${dove}: il suono segue i limiti su misura`);
  }
});

test("busto piu' inclinato di tutti ma entro la sicurezza: dopo la prova va bene, se peggiora no", () => {
  for (const ruota of [0, 90]) {
    const suo = fino(80, { schiena: 49 }), { misure } = prova(cinque(suo), { ruota });
    const limiti = limitiPer("mezzo", { [ruota ? "profilo" : "fronte"]: { profondita: "mezzo", misure } });
    assert.deepEqual(allena([suo], { ruota }).esiti, ["NESSUN ERRORE"], "vicino al limite di tutti: non si sa");
    assert.deepEqual(allena([suo, fino(80, { schiena: 57 })], { ruota, limiti }).esiti, ["SQUAT PERFETTO", "SCHIENA TROPPO INCLINATA"]);
  }
});

test("una prova fatta male non diventa il riferimento", () => {
  assert.deepEqual(prova(cinque(fino(118))), { motivo: "angolo" });
  assert.deepEqual(prova(cinque(fino(118)), { ruota: 90, profondita: "parallelo" }), { motivo: "angolo" });
  assert.deepEqual(prova(cinque(fino(106)), { profondita: "parallelo" }), { motivo: "angolo" }, "basta per il mezzo squat, non per il parallelo");
  for (const ruota of [0, 90]) assert.deepEqual(prova(cinque(fino(80, { schiena: 54 })), { ruota }), { motivo: "schiena" });
  assert.deepEqual(prova(cinque(fino(80, { testa: 50 })), { ruota: 90 }), { motivo: "collo" });
  assert.deepEqual(prova(cinque((q) => ({ ...fino(80)(q), ginocchia: [0.16 * q, 0.19 * q] }))), { motivo: "ginocchio" });
});

test("uno squat diverso dagli altri si scarta, due no", () => {
  const bene = fino(80), { misure } = prova([bene, bene, fino(118), bene, bene]);
  assert.ok(Math.abs(misure.angolo.valore - 80) < 3 && misure.angolo.scarto < 3);
  assert.deepEqual(prova([bene, fino(116), bene, fino(118), bene]), { motivo: "diversi" });
  const squat = [1, 2, 3, 4, 5].map((n) => ({ angolo: 80 + n, schiena: n === 3 ? 12 : 0, collo: null }));
  assert.deepEqual(togliDiverso(squat).map((s) => s.angolo), [81, 82, 84, 85]);
});

const VISTE = ["fronte", "profilo"], LATI = VISTE.flatMap((v) => Object.keys(PROFONDITA).map((p) => [v, p]));
/** Prova con lo stesso valore, spostato di tanti rumori dal limite di tutti, per ogni misura. */
const inventata = (quanti, scarto, profondita = "parallelo") => Object.fromEntries(VISTE.map((v) => [v, { profondita, misure: Object.fromEntries(
  Object.entries(MISURE).map(([n, { rumore, verso, limite = PROFONDITA[profondita][v][0] }]) => [n, { valore: limite + verso * quanti * rumore, scarto: scarto * rumore }])) }]));

test("limiti su misura: mai oltre la sicurezza, mai piu' severi di prima, e un margine piu' largo per chi e' irregolare", () => {
  const errore = { schiena: 8, valgo: 0.82, ginocchio: -0.17, tallone: 0.06, sporgenza: 0.013, collo: 15 }; // da dove si segnava un errore prima della prova
  for (const [v, p] of LATI) {
    const tutti = limitiPer(p)[v], casi = [-20, -3, -1, 0, 1, 5].flatMap((q) => [0, 1, 4].map((s) => limitiPer(p, inventata(q, s, p))[v]));
    for (const l of casi) {
      assert.ok(l.angolo >= tutti.angolo && l.angolo <= tutti.angolo + MISURE.angolo.largo);
      assert.equal(l.altezza, tutti.altezza);
      for (const [n, soglia] of Object.entries(errore)) {
        const { verso, limite, largo, rumore } = MISURE[n];
        assert.ok(verso * l[n][1] >= verso * soglia - 1e-9, `${n}: errore da ${l[n][1]}, prima da ${soglia}`);
        assert.ok(verso * l[n][0] <= verso * limite + largo + 1e-9, `${n}: va bene fino a ${l[n][0]}`);
        assert.ok(Math.abs(verso * (l[n][1] - l[n][0]) - rumore) < 1e-9);
      }
    }
    const [regolare, irregolare] = [0, 1].map((s) => limitiPer(p, inventata(-1.5, s, p))[v]);
    for (const n of Object.keys(errore)) assert.ok(MISURE[n].verso * irregolare[n][0] > MISURE[n].verso * regolare[n][0], n);
  }
});

test("la prova di un lato non cambia l'altro, e quella del mezzo squat non rende piu' facile il parallelo", () => {
  const { fronte } = inventata(1, 0, "mezzo");
  assert.deepEqual(limitiPer("mezzo", { fronte }).profilo, limitiPer("mezzo").profilo);
  assert.notDeepEqual(limitiPer("mezzo", { fronte }).fronte, limitiPer("mezzo").fronte);
  assert.equal(limitiPer("parallelo", { fronte }).fronte.angolo, PROFONDITA.parallelo.fronte[0]);
  assert.deepEqual(limitiPer("mezzo", {}), limitiPer("mezzo"));
});

test("vicino al limite non si giudica: rivedendo la stessa ripetizione non si passa mai da \"perfetto\" a errore", () => {
  for (const [v, p] of LATI) for (const prova of [{}, inventata(0.5, 1, p)]) for (const [n, { rumore, verso }] of Object.entries(MISURE)) {
    if (n === "angolo") continue;
    const limiti = limitiPer(p, prova)[v];
    for (let k = -3; k < 3; k += 0.05) {
      const [a, b] = [k, k + 0.99].map((x) => giudica(n, limiti[n][0] + verso * x * rumore, limiti));
      assert.ok(!(a === "bene" && b === "errore"), `${n}: ${k}`);
    }
  }
  assert.equal(giudica("collo", null, limitiPer("mezzo").profilo), null);
});

test("busto a cavallo del limite: ne' errore ne' perfetto", () => {
  assert.deepEqual(allena([fino(80, { schiena: 42 }), fino(80, { schiena: 49 }), fino(80, { schiena: 55 })], { ruota: 90 }).esiti,
    ["SQUAT PERFETTO", "NESSUN ERRORE", "SCHIENA TROPPO INCLINATA"]);
});
