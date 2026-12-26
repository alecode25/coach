// Una serie registrata si rifa' identica dal file? E lo strumento che la analizza trova gli errori giusti?
import test from "node:test";
import assert from "node:assert/strict";
import { SquatEngine } from "../web/engine.js";
import { Registro, TIPI, rileggi } from "../web/raccolta.js";
import { analizza } from "../strumenti/prova_limiti.mjs";
import { corpo, discesa, piatta, IN_PIEDI } from "./corpo.mjs";

/** Serie registrata come fa l'app. posa(q, n): il corpo quando si e' scesi di q nella ripetizione n. riparte: secondi a cui l'app ricalibra. */
function registra(posa, { persona = "A", tipo = "buoni-fronte", quanti = 4, storto = 0, riparte = null, fatti = quanti } = {}) {
  const registro = new Registro({ persona, altezza: 175, tipo, profondita: "mezzo" }), righe = [];
  const motore = new SquatEngine({ salva: (r) => righe.push(r), verticale: () => registro.pendenza(storto) });
  for (let i = 0; i < 30 * (3 + 3 * quanti); i++) {
    const t = 1000 + i / 30, q = discesa(i / 30), punti = corpo({ ruota: TIPI[tipo].vista === "profilo" ? 90 : 0, ...posa(q, Math.max(0, Math.floor((i / 30 - 3) / 3))) });
    if (i === riparte * 30) {
      const { repCount } = motore;
      motore.nuovaSerie();
      motore.repCount = repCount;
      registro.riparti(repCount);
    }
    const f = [t, punti, piatta(punti, 0.6), 0.6, i % 3 ? null : { sporge: 0.001, spessore: 0.25 }];
    registro.fotogramma(...f);
    motore.update(...f);
  }
  return { righe, file: JSON.parse(JSON.stringify(registro.file(righe.length, fatti))) };
}
const fino = (angolo, altro = {}) => (q) => ({ ginocchio: IN_PIEDI - (IN_PIEDI - angolo) * q, ...Object.fromEntries(Object.entries(altro).map(([k, v]) => [k, v * q])) });

test("dal file la serie si rifa' uguale: stesso conto, stessi giudizi, stesse misure", () => {
  for (const [nome, come, posa] of [["di fronte", {}, fino(85)], ["di lato", { tipo: "buoni-lato" }, fino(85)], ["poco profondi", { tipo: "poco-profondi" }, fino(120)],
    ["ricalibrata a meta'", { riparte: 9 }, fino(85)], ["telefono storto", { storto: 6, tipo: "buoni-lato" }, fino(85)]]) {
    const { righe, file } = registra(posa, come), di_nuovo = rileggi(file).righe;
    assert.ok(righe.length >= 3, nome);
    const conta = (r) => r.map((x) => [x.rep, x.esito, x.vista, x.controllati]);
    assert.deepEqual(conta(di_nuovo), conta(righe), nome);
    di_nuovo.forEach((r, i) => assert.ok(Math.abs(r.min_knee_angle - righe[i].min_knee_angle) < 0.3 && r.telefono_storto_deg === righe[i].telefono_storto_deg, nome));
  }
});

test("nel file ci sono solo i punti che usa il motore: del viso naso e orecchie, che servono per la testa bassa", () => {
  const { file } = registra(fino(85), { quanti: 1 });
  assert.deepEqual(file.punti.filter((i) => i < 11), [0, 7, 8]);
  assert.deepEqual(Object.keys(file).sort(), ["altezza_cm", "contati", "data", "fatti", "formato", "passi", "pendenze", "persona", "profondita", "punti", "tipo"]);
  for (const p of file.passi) if (typeof p[0] === "number") assert.deepEqual([p.length, p[1].length, p[2].length], [4, 3 * file.punti.length, 3 * file.punti.length]);
});

test("lo strumento: conto, errori inventati e mancati, con i limiti di tutti e su misura", () => {
  // B fa squat buoni ma non arriva piu' giu' di 108 gradi: con i limiti di tutti risultano sbagliati
  const file = [
    registra(fino(80), { persona: "A", quanti: 8 }).file, registra(fino(120), { persona: "A", tipo: "poco-profondi", quanti: 3, fatti: 4 }).file,
    registra(fino(108), { persona: "B", quanti: 8 }).file, registra(fino(80), { persona: "B", tipo: "talloni", quanti: 3 }).file,
  ];
  const { conteggio, persone } = analizza(file);
  assert.deepEqual(conteggio, { fronte: { serie: 4, giuste: 3, fatti: 23, contati: 22 }, profilo: { serie: 0, giuste: 0, fatti: 0, contati: 0 } });
  const [a, b] = ["A", "B"].map((p) => persone[p].giudizi);
  assert.deepEqual(a["buoni-fronte"], { tutti: { rep: 3, segnalate: 0 }, suMisura: { rep: 3, segnalate: 0 } }, "i primi cinque fanno da prova, si giudicano gli altri");
  assert.deepEqual(a["poco-profondi"], { tutti: { rep: 3, segnalate: 3 }, suMisura: { rep: 3, segnalate: 3 } });
  assert.deepEqual(b["buoni-fronte"], { tutti: { rep: 3, segnalate: 3 }, suMisura: { rep: 3, segnalate: 0 } });
  assert.deepEqual(b.talloni, { tutti: { rep: 3, segnalate: 0 }, suMisura: { rep: 3, segnalate: 0 } }, "talloni a terra: l'errore cercato non c'e'");
  assert.ok(persone.A.misure.fronte.angolo.stessa < 6 && persone.A.misure.fronte.angolo.tra < 2);
});
