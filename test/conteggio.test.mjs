// Il motore conta e giudica? Corpi finti, senza fotocamera ne' MediaPipe.
import test from "node:test";
import assert from "node:assert/strict";
import { SquatEngine } from "../web/engine.js";
import { riassumi } from "../web/controlli.js";
import { corpo, discesa, piatta, IN_PIEDI } from "./corpo.mjs";

const squat = (angolo) => (q) => ({ ginocchio: IN_PIEDI - (IN_PIEDI - angolo) * q });
const PIEDE = (q) => ({ altro: IN_PIEDI - 100 * q, gesto: "piede" }), GINOCCHIO = (q) => ({ altro: IN_PIEDI - 82 * q, gesto: "ginocchio" });
/** Di fronte MediaPipe nello spazio piega le gambe meno del vero: qui legge 130 gradi quando sono a 80. L'immagine resta giusta. */
const LETTO_MALE = (posa) => {
  const meno = (angolo) => IN_PIEDI - (IN_PIEDI - angolo) * 0.457;
  return { ...posa, ...("ginocchio" in posa && { ginocchio: meno(posa.ginocchio) }), ...("altro" in posa && { altro: meno(posa.altro) }) };
};

const DRITTA = { sporge: 0, spessore: 0.25 };
/** Allenamento di 16 secondi: 4 ripetizioni complete. Restituisce le righe salvate. dorso: contorno della schiena, null = non letto. */
function allena(gesto, { ruota = 90, fermo = 3, aspect = 1, storto = 0, immagine, letto = (posa) => posa, dorso = DRITTA, opzioni = {}, ogni = () => {} } = {}) {
  const righe = [], motore = new SquatEngine({ salva: (r) => righe.push(r), ...opzioni }), gradi = (t) => (typeof storto === "function" ? storto(t) : storto);
  for (let i = 0; i < 30 * 16; i++) {
    const t = i / 30, posa = { ruota, ...gesto(discesa(t, fermo), t) }, punti = gira(corpo(posa), gradi(t));
    motore.update(t, gira(corpo(letto(posa)), gradi(t)), immagine ? immagine(punti, aspect) : piatta(punti, aspect), aspect, dorso);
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

test("di fronte, ginocchio letto male: chi parte subito non perde ripetizioni", () => {
  for (const fermo of [0.3, 0.5, 0.8]) {
    for (const storto of [-15, 0, 15]) {
      const righe = allena(squat(80), { ruota: 0, fermo, storto, letto: LETTO_MALE });
      assert.equal(righe.length, 5, `fermo ${fermo} secondi, telefono ${storto}`);
      assert.equal(esiti(righe), "SQUAT PERFETTO", `fermo ${fermo} secondi, telefono ${storto}`);
    }
  }
});

test("di fronte, prima della calibrazione: alzare un piede, girarsi o sistemarsi non conta", () => {
  const passo = (dx, scala) => (punti) => piatta(punti).map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * scala + dx, y: 0.5 + (p.y - 0.5) * scala }));
  for (const letto of [(posa) => posa, LETTO_MALE]) {
    for (const gesto of [PIEDE, GINOCCHIO, (q) => ({ ruota: 90 * q }), (q) => ({ schiena: 60 * q })]) {
      assert.equal(allena(gesto, { ruota: 0, fermo: 0.5, letto }).length, 0);
    }
    for (const [dx, scala] of [[0.1, 1], [0, 0.8], [0, 1.2]]) { // di lato, indietro, avanti
      let q = 0;
      const immagine = (punti) => passo(dx * q, 1 + (scala - 1) * q)(punti);
      assert.equal(allena((x) => { q = x; return {}; }, { ruota: 0, fermo: 0.5, letto, immagine }).length, 0, `spostamento ${dx}, scala ${scala}`);
    }
  }
});

test("squat poco profondo: contato ma segnalato, e il parallelo chiede di piu'", () => {
  assert.equal(esiti(allena(squat(122))), "POCO PROFONDO");
  assert.equal(esiti(allena(squat(105))), "SQUAT PERFETTO");
  assert.equal(esiti(allena(squat(105), { opzioni: { profondita: "parallelo" } })), "POCO PROFONDO");
});

/** Allenamento con i segnali di profondita': righe, istanti dei segnali e ripetizione in cui arrivano. */
function conSegnali(gesto, { opzioni, ...come } = {}) {
  const istanti = [], reps = [];
  let fatte = 0;
  const righe = allena(gesto, { ...come, ogni: (m) => { fatte = m.repCount; }, opzioni: { ...opzioni, arrivato: (t) => { istanti.push(t); reps.push(fatte + 1); } } });
  return { righe, istanti, reps };
}
const profonde = (righe) => righe.filter((r) => !r.esito.includes("POCO PROFONDO")).map((r) => r.rep);

test("segnale di profondita': una volta per ripetizione, appena si arriva e prima di risalire", () => {
  for (const [profondita, ruota, soglia] of [["mezzo", 0, 103], ["mezzo", 90, 110], ["parallelo", 0, 93], ["parallelo", 90, 100]]) {
    for (const letto of ruota ? [undefined] : [undefined, LETTO_MALE]) {
      const { istanti, reps } = conSegnali(squat(70), { ruota, letto, opzioni: { profondita } }), dove = `${profondita}, ruotato ${ruota}, ${letto ? "letto male" : "letto bene"}`;
      assert.deepEqual(reps.slice(0, 4), [1, 2, 3, 4], dove); // la quinta resta a meta'
      istanti.forEach((t, i) => {
        const arrivo = 3 + 3 * i + (3 * Math.acos(1 - (2 * (IN_PIEDI - soglia)) / (IN_PIEDI - 70))) / (2 * Math.PI); // il ginocchio passa dalla soglia
        assert.ok(Math.abs(t - arrivo) < 0.2 && t < 4.5 + 3 * i, `${dove}: soglia a ${arrivo.toFixed(2)} s, segnale a ${t.toFixed(2)} s`);
      });
    }
  }
});

test("segnale di profondita': alla stessa altezza di fronte e di profilo, con gli angoli letti male come nei video veri", () => {
  /** Di profilo MediaPipe legge le gambe piu' dritte del vero: circa 110 gradi quando sono a 103. */
  const DI_PROFILO = (posa) => ({ ...posa, ginocchio: IN_PIEDI - (IN_PIEDI - posa.ginocchio) * 0.9 });
  const lento = (t, fermo) => squat(70)(discesa(t, fermo, 6)).ginocchio; // si scende piano: tra due fotogrammi passano meno di 2 gradi
  for (const profondita of ["mezzo", "parallelo"]) {
    const [fronte, profilo] = [[0, LETTO_MALE], [90, DI_PROFILO]].map(([ruota, letto]) => {
      const { istanti } = conSegnali((_, t) => ({ ginocchio: lento(t, 3) }), { ruota, letto, opzioni: { profondita } });
      assert.equal(istanti.length, 2, `${profondita}, ruotato ${ruota}`);
      return lento(istanti[0], 3);
    });
    assert.ok(Math.abs(fronte - profilo) < 3, `${profondita}: ginocchio davvero a ${fronte.toFixed(0)} gradi di fronte, ${profilo.toFixed(0)} di profilo`);
  }
});

test("segnale di profondita': solo se poi la ripetizione risulta abbastanza profonda, anche al limite e con punti che tremano", () => {
  let si = 0, no = 0;
  for (const profondita of ["mezzo", "parallelo"]) {
    for (const [h, d] of [[0.3, 1.5], [1.6, 3.5]]) {
      for (const ruota of [0, 90]) {
        for (const fermo of [0.5, 3]) {
          for (let angolo = 76; angolo <= 124; angolo += 4) {
            const { righe, reps } = conSegnali(squat(angolo), { ruota, fermo, aspect: 16 / 9, immagine: fotocamera(h, d), opzioni: { profondita } });
            assert.deepEqual(reps.filter((n) => n <= righe.length), profonde(righe), `${profondita}, altezza ${h}, ruotato ${ruota}, fermo ${fermo}, ginocchio ${angolo}`);
            si += profonde(righe).length;
            no += righe.length - profonde(righe).length;
          }
        }
      }
    }
  }
  assert.ok(si > 100 && no > 100, `servono casi da tutte e due le parti: ${si} profonde, ${no} no`);
});

test("dopo il segnale il giudizio non cambia idea: si siede all'indietro fino alla profondita' scelta, poi porta avanti le ginocchia", () => {
  const gesto = (q) => ({ ...squat(102)(q), tibia: 4 - 12 * q + 18 * Math.max(0, (q - 0.98) / 0.02) });
  const { righe, reps } = conSegnali(gesto, { opzioni: { profondita: "parallelo" } });
  assert.deepEqual(reps.slice(0, 4), [1, 2, 3, 4]);
  assert.ok(righe.every((r) => r.hip_knee_diff_m > 0.07 && r.min_knee_angle > 100), "nel punto piu' basso le anche sono risalite: altrimenti questa prova non prova niente");
  assert.deepEqual(profonde(righe), [1, 2, 3, 4]);
});

test("segnale di profondita': niente per un piede alzato, un ginocchio alzato, chi si gira o si inchina", () => {
  for (const gesto of [PIEDE, GINOCCHIO, (q) => ({ ruota: 90 * q }), (q) => ({ schiena: 70 * q })]) {
    for (const ruota of [0, 90]) for (const fermo of [0.5, 3]) assert.deepEqual(conSegnali(gesto, { ruota, fermo }).istanti, []);
  }
});

test("testa bassa: segnalata di profilo", () => {
  assert.equal(esiti(allena((q) => ({ ...squat(80)(q), testa: 50 * q }))), "TESTA TROPPO BASSA");
});

test("ginocchia in dentro: segnalate di fronte, tutte e due o una sola", () => {
  const con = (sinistro, destro) => allena((q) => ({ ...squat(80)(q), ginocchia: [sinistro * q, destro * q] }), { ruota: 0 });
  assert.equal(esiti(con(-0.05, 0.05)), "GINOCCHIA IN DENTRO");
  assert.equal(esiti(con(0.1, -0.1)), "SQUAT PERFETTO", "in fuori va bene");
  assert.equal(esiti(con(0.13, 0.16)), "NESSUN ERRORE", "cede poco: non si sa, quindi ne' errore ne' perfetto");
  const unoSolo = con(0.16, 0.19); // la distanza tra le ginocchia resta quasi uguale: si vede solo guardandole una per una
  assert.equal(esiti(unoSolo), "GINOCCHIA IN DENTRO");
  assert.ok(unoSolo.every((r) => r.ginocchio_lato === "destro"));
});

/** Talloni piu' in alto o piu' in basso del vero nell'immagine: metri(q, t), con q = quanto si e' scesi. */
function talloni(metri, posa = squat(80)) {
  let ora = [0, 0];
  const immagine = (punti, aspect) => piatta(punti, aspect).map((p, i) => (i === 29 || i === 30 ? { ...p, y: p.y - 0.4 * metri(...ora) } : p));
  return allena((q, t) => { ora = [q, t]; return posa(q, t); }, { ruota: 0, immagine });
}

test("talloni alzati: segnalati se restano su, non per uno scatto di pochi fotogrammi", () => {
  assert.equal(esiti(talloni((q) => 0.1 * q)), "TALLONI SOLLEVATI");
  assert.equal(esiti(talloni((q) => (q > 0.99 ? 0.1 : 0))), "SQUAT PERFETTO");
});

test("calibrazione al buio, con talloni, gambe o ginocchia letti male: tornata la luce il giudizio e' giusto", () => {
  // Fino a 2 secondi e' buio; il primo squat comincia a 3
  const buio = (t) => t < 2, luce = (q) => ({ ginocchio: 160 - 80 * q });
  const gambe = (q, t) => (buio(t) ? { ginocchio: IN_PIEDI } : luce(q)); // lette piu' dritte del vero
  assert.equal(esiti(talloni((q, t) => (buio(t) ? -0.1 : 0), gambe)), "SQUAT PERFETTO");
  assert.equal(esiti(talloni((q, t) => (buio(t) ? -0.1 : 0.1 * q), gambe)), "TALLONI SOLLEVATI"); // chi li alza davvero non e' perdonato
  assert.equal(esiti(talloni(() => 0, (q, t) => ({ ...gambe(q, t), ginocchia: buio(t) ? [0.04, -0.04] : [0, 0] }))), "SQUAT PERFETTO");
});

test("discesa troppo veloce: consiglio alla seconda di fila, non a ogni ripetizione, e non e' un errore", () => {
  /** Quattro ripetizioni ogni 3 secondi: si scende in giu secondi e si risale in uno. */
  const conDiscesa = (giu, angolo = 80) => {
    const detto = [], posa = (_, t) => {
      const f = t < 3 ? 0 : (t - 3) % 3, q = f < giu ? (1 - Math.cos((Math.PI * f) / giu)) / 2 : f < giu + 1 ? (1 + Math.cos(Math.PI * (f - giu))) / 2 : 0;
      return squat(angolo)(q);
    };
    const righe = allena(posa, { ruota: 0, opzioni: { parla: (testo, clip) => { if (/^n\d/.test(clip[0])) detto.push(clip[1]); } } });
    return { righe, detto };
  };
  const veloce = conDiscesa(0.4), calma = conDiscesa(1.5);
  assert.deepEqual(veloce.detto.map((c) => c === "piano"), [false, true, false, false]);
  assert.equal(esiti(veloce.righe), "SQUAT PERFETTO");
  assert.ok(calma.righe.length === 4 && !calma.detto.includes("piano"));
  assert.deepEqual([...new Set(conDiscesa(0.4, 125).detto)], ["profondo"], "prima si corregge l'errore");
  // Tra un decimo e nove decimi di una discesa cosi' passa il 59% del tempo
  for (const [{ righe }, giu] of [[veloce, 0.4], [calma, 1.5]]) for (const r of righe) assert.ok(Math.abs(r.discesa_s - 0.59 * giu) < 0.1, `${giu} s, misurati ${r.discesa_s}`);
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

/** Opzioni di allena() per un telefono inclinato di storto(t) gradi in una stanza che lo dice; rumore(t) sporca la lettura. */
function conStanza(storto, rumore = () => 0) {
  let ora = 0;
  return { storto, ogni: (m, t) => { ora = t; }, opzioni: { verticale: () => storto(ora) + rumore(ora) } };
}
/** Busto vicino al limite: 42 gradi vanno bene, 52 sono troppi. */
const inclinato = (schiena) => (q) => ({ ...squat(80)(q), schiena: 4 + (schiena - 4) * q });

test("la pendenza si legge dalla stanza: chi sta in piedi pendendo di 5 gradi non fa sembrare storto il telefono", () => {
  for (const pende of [-5, 5]) for (const ruota of [0, 90]) {
    let motore;
    allena(squat(80), { ruota, storto: pende, ogni: (m) => { motore = m; }, opzioni: { verticale: () => 0 } });
    assert.equal(motore.pendenza, 0);
  }
});

for (const [vista, ruota] of [["di fronte", 0], ["di profilo", 90]]) {
  test(`${vista}, telefono spostato durante la serie: si corregge da solo e il giudizio resta giusto`, () => {
    for (const [schiena, giusto] of [[42, "SQUAT PERFETTO"], [52, "SCHIENA TROPPO INCLINATA"]]) {
      for (const [da, a] of [[0, 8], [0, -8], [10, -5]]) for (const quando of [6.2, 7, 7.9]) {
        let motore;
        const come = conStanza((t) => (t < quando ? da : a)), righe = allena(inclinato(schiena), { ruota, ...come, ogni: (m, t) => { motore = m; come.ogni(m, t); } });
        const caso = `schiena ${schiena}, da ${da} a ${a} a ${quando} secondi`;
        assert.equal(motore.pendenza, a, caso);
        assert.equal(righe.length, 4, caso);
        // Lo spostamento cade nella seconda ripetizione: li' l'inclinazione puo' non essere giudicata, le altre si'
        for (const i of [0, 2, 3]) assert.equal(righe[i].esito, giusto, `${caso}, ripetizione ${i + 1}`);
        if (schiena === 42) assert.ok(["SQUAT PERFETTO", "NESSUN ERRORE"].includes(righe[1].esito), `${caso}: ${righe[1].esito}`);
      }
    }
  });
}

test("se il telefono si muove a meta' ripetizione, l'inclinazione di quella ripetizione non risulta controllata", () => {
  const [, seconda, terza] = allena(squat(80), conStanza((t) => (t < 7 ? 0 : 8)));
  assert.equal(seconda.esito, "NESSUN ERRORE");
  assert.ok(!seconda.controllati.includes("inclinazione"));
  assert.equal(terza.esito, "SQUAT PERFETTO");
});

test("una lettura sbagliata da sola, o che balla di un grado, non cambia la pendenza", () => {
  for (const rumore of [(t) => (Math.floor(t * 2) % 4 === 3 ? 7 : 0), (t) => Math.sin(t * 9)]) {
    const viste = new Set(), come = conStanza(() => 3, rumore);
    const righe = allena(squat(80), { ...come, ogni: (m, t) => { come.ogni(m, t); if (m.baseline) viste.add(m.pendenza); } });
    assert.equal(viste.size, 1);
    assert.equal(esiti(righe), "SQUAT PERFETTO");
  }
});

test("stanza senza righe: il telefono spostato si riconosce dal corpo fermo, chi si piega in avanti no", () => {
  const cambio = (gesto, come) => { // gradi tra la prima e l'ultima pendenza
    const viste = [], righe = allena(gesto, { ...come, ogni: (m) => { if (m.baseline) viste.push(m.pendenza); } });
    assert.equal(esiti(righe), "SQUAT PERFETTO");
    return viste.at(-1) - viste[0];
  };
  assert.ok(Math.abs(cambio(squat(80), { fermo: 7, storto: (t) => (t < 4 ? 0 : 9) }) - 9) < 0.5);
  assert.equal(cambio((q, t) => ({ ...squat(80)(q), ...(t > 4 && t < 7 && { schiena: 35 }) }), { fermo: 9 }), 0);
});

test("telefono spostato oltre i 20 gradi: chiede di raddrizzarlo", () => {
  let avvisi = 0;
  const come = conStanza((t) => (t < 8 ? 0 : 28));
  allena(squat(80), { ...come, ogni: (m, t) => { come.ogni(m, t); avvisi += m.storto; } });
  assert.ok(avvisi > 0);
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

const SENZA_PIEDI = (punti) => piatta(punti).map((p, i) => (i >= 29 ? { ...p, visibility: 0.2 } : p));

test("perfetto solo se si e' visto tutto quello che si controlla da quel lato", () => {
  const casi = [
    ["di fronte", { ruota: 0 }, "SQUAT PERFETTO", "profondità + inclinazione della schiena + ginocchia + talloni"],
    ["di fronte, piedi non visibili", { ruota: 0, immagine: SENZA_PIEDI }, "NESSUN ERRORE", "profondità + inclinazione della schiena"],
    ["di profilo", {}, "SQUAT PERFETTO", "profondità + inclinazione della schiena + curva della schiena + testa"],
    ["di profilo, contorno non letto", { dorso: null }, "NESSUN ERRORE", "profondità + inclinazione della schiena + testa"],
  ];
  for (const [nome, come, esito, controllati] of casi) {
    const detto = [], righe = allena(squat(80), { ...come, opzioni: { parla: (testo, clip) => { if (/^n\d/.test(clip[0])) detto.push([testo, clip.length]); } } });
    assert.equal(righe.length, 4, nome);
    assert.equal(esiti(righe), esito, nome);
    assert.deepEqual([...new Set(righe.map((r) => r.controllati))], [controllati], nome);
    assert.deepEqual(detto[0], esito === "SQUAT PERFETTO" ? ["1, perfetto", 2] : ["1", 1], nome);
  }
});

test("un errore visto resta un errore, anche se il resto non si vede", () => {
  assert.equal(esiti(allena(squat(122), { ruota: 0, immagine: SENZA_PIEDI })), "POCO PROFONDO");
});

test("riepilogo: cosa si e' controllato, cosa no, e da che lato rifarlo", () => {
  const fronte = allena(squat(80), { ruota: 0 }), profilo = allena(squat(80)), cieco = allena(squat(80), { dorso: null });
  const base = ["profondità", "inclinazione della schiena"];
  assert.deepEqual(riassumi(fronte), { si: [...base, "ginocchia", "talloni"], inParte: [], no: ["curva della schiena", "testa"],
    consigli: ["Fai una serie anche di lato: solo da lì si vedono curva della schiena e testa."] });
  assert.deepEqual(riassumi(profilo), { si: [...base, "curva della schiena", "testa"], inParte: [], no: ["ginocchia", "talloni"],
    consigli: ["Fai una serie anche di fronte: solo da lì si vedono ginocchia e talloni."] });
  assert.deepEqual(riassumi([...fronte, ...profilo]), { si: [...base, "ginocchia", "talloni", "curva della schiena", "testa"], inParte: [], no: [], consigli: [] });
  const misto = riassumi([...fronte, ...profilo, ...cieco]);
  assert.deepEqual([misto.inParte, misto.no], [["curva della schiena (4 su 8)"], []]);
  assert.deepEqual(misto.consigli, ["Di lato scendi con calma, tieni tutto il corpo nell'inquadratura e metti una maglia aderente."]);
});
