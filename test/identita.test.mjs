// Il conto e' di una persona sola? Corpi finti con vestiti di colori diversi, letti come li legge l'app.
import test from "node:test";
import assert from "node:assert/strict";
import { Identita, coloriDa } from "../web/identita.js";
import { corpo, discesa, piatta, IN_PIEDI } from "./corpo.mjs";

// Colori Lab di busto, coscia e stinco, di fronte e di profilo: di lato il braccio copre la maglia
const VESTITI = {
  anna: { fronte: [[45, 1, 8], [27, 17, 6], [18, 16, 5]], profilo: [[58, 0, 10], [26, 16, 6], [20, 15, 5]] },
  bruno: { fronte: [[60, 10, 18], [6, 1, -2], [7, 1, -2]], profilo: [[51, 15, 21], [5, 2, -2], [6, 1, -2]] },
  annaInMaglietta: { fronte: [[20, 5, -30], [27, 17, 6], [18, 16, 5]], profilo: [[20, 5, -30], [26, 16, 6], [20, 15, 5]] },
};

class Scena {
  constructor() { this.chi = new Identita(); this.t = 0; this.eventi = []; this.letture = 0; }

  /** Per "sec" secondi si vede "nome" (null: nessuno). come: { ruota, x, ginocchio, buio } o una funzione del tempo. */
  mostra(sec, nome, come = {}) {
    for (let i = 0; i < sec * 30; i++) {
      this.t += 1 / 30;
      if (!nome) continue;
      const { ruota = 0, x = 0, ginocchio = IN_PIEDI, buio = false } = typeof come === "function" ? come(i / 30) : come;
      const punti = corpo({ ruota, ginocchio }), lm = piatta(punti, 16 / 9).map((p) => ({ ...p, x: p.x + x }));
      const evento = this.chi.aggiorna(this.t, lm, punti, 16 / 9, () => {
        this.letture++;
        const [busto, coscia, stinco] = VESTITI[nome][ruota > 50 ? "profilo" : "fronte"];
        return { busto, coscia, stinco, sfondo: Array(100).fill(buio ? [20, 0, 5] : [50, 0, 5]) };
      });
      if (!evento) continue;
      this.eventi.push(`${nome} ${evento}`);
      if (evento === "nuova") this.chi.accogli({ reps: 5 });
      if (evento === "torna") this.ripreso = this.chi.riprendi();
    }
    return this;
  }
}
const scena = () => new Scena().mostra(3, "anna");
const PROFILO = { ruota: 90 }, SQUAT = (t) => ({ ginocchio: IN_PIEDI - 92 * discesa(t, 0) });

for (const [nome, s, attesi] of [
  ["si gira", () => scena().mostra(3, "anna", PROFILO).mostra(2, "anna"), []],
  ["esce e rientra nello stesso punto", () => scena().mostra(4, null).mostra(3, "anna"), []],
  ["esce e rientra di profilo", () => scena().mostra(4, null).mostra(3, "anna", PROFILO), []],
  ["esce e rientra in un altro punto: serve ricalibrare", () => scena().mostra(4, null).mostra(3, "anna", { x: 0.25 }), ["anna spostato"]],
  ["un altro prende il posto", () => scena().mostra(3, null).mostra(4, "bruno"), ["bruno nuova"]],
  ["un altro prende il posto, di profilo", () => scena().mostra(3, null).mostra(4, "bruno", PROFILO), ["bruno nuova"]],
  ["un altro subito, senza pausa", () => scena().mostra(4, "bruno", { x: 0.25 }), ["bruno nuova"]],
  ["un altro fa squat dopo un secondo", () => scena().mostra(3, null).mostra(1, "bruno").mostra(3, "bruno", SQUAT), ["bruno nuova"]],
  ["qualcuno passa davanti camminando", () => scena().mostra(3, "bruno", (t) => ({ x: t * 0.15 - 0.2 })).mostra(3, "anna"), []],
  ["qualcuno si ferma un secondo e va via", () => scena().mostra(1.2, "bruno", { x: 0.25 }).mostra(3, "anna"), []],
  ["si toglie la felpa senza uscire", () => scena().mostra(6, "annaInMaglietta").mostra(2, null).mostra(3, "annaInMaglietta"), []],
  ["cambia la luce", () => scena().mostra(4, "bruno", { buio: true }), []],
  ["accovacciati non si giudica", () => scena().mostra(4, "bruno", { ginocchio: 80 }), []],
]) test(nome, () => assert.deepEqual(s().eventi, attesi));

test("chi torna prima che l'altro faccia uno squat riprende il suo conto", () => {
  const s = scena().mostra(3, null).mostra(4, "bruno").mostra(2, null).mostra(3, "anna");
  assert.deepEqual(s.eventi, ["bruno nuova", "anna torna"]);
  assert.deepEqual(s.ripreso, { reps: 5 });
});
test("chi torna dopo che l'altro ha cominciato riparte da zero", () => {
  const s = scena().mostra(3, null).mostra(4, "bruno");
  s.chi.prima = null; // lo fa l'app alla prima ripetizione
  assert.deepEqual(s.mostra(2, null).mostra(4, "anna").eventi, ["bruno nuova", "anna nuova"]);
});
test("in allenamento i colori si leggono di rado", () => assert.ok(new Scena().mostra(10, "anna").letture <= 26));

test("i colori vengono dal corpo, lo sfondo da intorno", () => {
  const w = 160, h = 90, lm = piatta(corpo({ ruota: 0 }), w / h), dati = new Uint8ClampedArray(w * h * 4).fill(128);
  for (let y = 0; y < h; y++) for (let x = 70; x < 90; x++) dati.set([200, 20, 20], 4 * (y * w + x));
  const { busto, sfondo } = coloriDa(dati, w, h, lm);
  assert.ok(busto[1] > 50, "maglia rossa");
  assert.ok(Math.abs(sfondo[0][1]) < 2, "muro grigio");
  assert.equal(coloriDa(dati, w, h, lm.map((p) => ({ ...p, x: p.x + 1 }))), null, "fuori dall'immagine");
});
