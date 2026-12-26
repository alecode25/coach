// Tempi delle ripetizioni e segni di stanchezza, senza fotocamera.
import test from "node:test";
import assert from "node:assert/strict";
import { descrivi, stanchezza, tempi, troppoVeloce, velocitaRelativa } from "../web/ritmo.js";

/** Da 170 a 80 gradi in giu secondi, fermi in fondo per mezzo secondo, poi su: tutto a velocita' costante. */
function traccia(giu, su, fps = 20, fino = 0.75) {
  const v = [];
  for (let i = 0; i / fps <= 0.5 + giu + 0.5 + su * fino; i++) {
    const t = i / fps - 0.5, q = t < 0 ? 0 : t < giu ? t / giu : t < giu + 0.5 ? 1 : 1 - (t - giu - 0.5) / su;
    v.push([i / fps, 170 - 90 * q]);
  }
  return v;
}
const circa = (a, b, piu) => assert.ok(Math.abs(a - b) <= piu, `${a} invece di ${b}`);

test("tempi: discesa tra un decimo e nove decimi, risalita fino al 60%, anche a 15 fotogrammi al secondo", () => {
  for (const fps of [15, 30, 60]) {
    for (const [giu, su] of [[0.5, 0.5], [1, 2], [2.5, 0.8]]) {
      const { discesa, risalita, velocita } = tempi(traccia(giu, su, fps), 170);
      circa(discesa, 0.8 * giu, 0.03);
      circa(risalita, 0.5 * su, 0.03);
      circa(velocita, 90 / su, 0.1 * (90 / su));
    }
  }
});

test("tempi: niente numeri inventati se manca un pezzo", () => {
  const intera = traccia(1, 1), buco = intera.filter(([t]) => t < 0.8 || t > 1.2);
  assert.equal(tempi(buco, 170).discesa, null);
  assert.ok(tempi(buco, 170).risalita > 0);
  assert.equal(tempi(intera.filter(([t]) => t > 0.9), 170).discesa, null, "discesa vista a meta'");
  assert.equal(tempi(traccia(1, 1, 20, 0.3), 170).risalita, null, "fermato a meta' risalita");
  assert.deepEqual(tempi([], 170), { discesa: null, risalita: null, velocita: null });
  assert.equal(troppoVeloce({}), false);
});

const serie = (velocita, angoli = velocita.map(() => 85), vista = "fronte") =>
  velocita.map((v, i) => ({ rep: i + 1, vista, ...(v && { risalita_gradi_s: v }), min_knee_angle: angoli[i] }));

test("stanchezza: solo con un calo netto, non per uno squat diverso dagli altri", () => {
  // Risalite dei video veri, dove nessuno era stanco
  for (const v of [[111, 108, 168, 142, 119, 130], [158, 197, 265, 190, 181, 313], [267, 245, 195, 231, 211, 220]]) assert.equal(stanchezza(serie(v)), null);
  assert.equal(stanchezza(serie([200, 200, 200, 200, 200, 200, 200, 90])), null, "solo l'ultimo");
  assert.deepEqual(stanchezza(serie([200, 210, 190, 180, 150, 120, 110, 100])), { piuLente: 45, menoProfonde: 0 });
  assert.deepEqual(stanchezza(serie(Array(9).fill(200), [80, 82, 81, 85, 88, 92, 98, 100, 99])), { piuLente: 0, menoProfonde: 18 });
});

test("stanchezza: pochi squat o girarsi a meta' serie non la inventano", () => {
  assert.equal(stanchezza(serie([200, 200, 100, 90, 80])), null);
  assert.equal(stanchezza([...serie([200, 200, 200]), ...serie([90, 90, 90], undefined, "profilo")]), null);
  assert.equal(stanchezza(serie([200, null, null, null, null, 90])), null, "quasi niente di misurato");
});

test("frasi e percentuali", () => {
  assert.equal(descrivi({ piuLente: 45, menoProfonde: 0 }), "Verso la fine risalivi il 45% più piano.");
  assert.equal(descrivi({ piuLente: 31, menoProfonde: 16 }), "Verso la fine risalivi il 31% più piano e piegavi le ginocchia 16 gradi in meno.");
  assert.deepEqual(velocitaRelativa([...serie([200, 100, 300, 50, null]), ...serie([80, 40], undefined, "profilo")]).map((v) => v && Math.round(v)), [100, 50, 150, 25, null, 133, 67]);
});
