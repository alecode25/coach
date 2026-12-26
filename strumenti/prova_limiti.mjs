// Rilegge i file della raccolta dati (web/raccolta.js) e dice se i limiti di web/limiti.js reggono:
//   node strumenti/prova_limiti.mjs cartella-con-i-file
// Conto: quante serie sono contate giuste. Giudizi: squat buoni segnati come sbagliati ed errori veri non visti, persona per persona, con i limiti
// uguali per tutti e con quelli su misura (la prova sono i primi cinque squat buoni, poi esclusi). Misure: quanto cambiano sulla stessa ripetizione
// rivista con altri fotogrammi, e tra una ripetizione e l'altra. Le persone non usate per scegliere i limiti vanno guardate a parte.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { pulita } from "../web/controlli.js";
import { MISURE, limitiPer } from "../web/limiti.js";
import { QUANTI, valuta } from "../web/prova.js";
import { TIPI, rileggi } from "../web/raccolta.js";

// Stessa serie, fotogrammi diversi: tutti, uno si' e uno no, due su tre
const GIRI = [() => true, (i) => i % 2 === 0, (i) => i % 2 === 1, (i) => i % 3 !== 0, (i) => i % 3 !== 1, (i) => i % 3 !== 2];
const BUONI = { fronte: "buoni-fronte", profilo: "buoni-lato" };

const numeri = (v) => v.filter(Number.isFinite);
const ampiezza = (v) => (v.length > 1 ? Math.max(...v) - Math.min(...v) : NaN);
const media = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);

/** Per ogni misura: { stessa, tra }, le ampiezze medie sulla stessa ripetizione e tra ripetizioni diverse. */
function variazioni(serie) {
  const esito = {};
  for (const nome of Object.keys(MISURE)) {
    const stessa = [], tra = [];
    for (const file of serie) {
      const giri = GIRI.map((prendi) => rileggi(file, { prendi }).misure), pieni = giri.filter((m) => m.length === giri[0].length);
      giri[0].forEach((_, i) => stessa.push(ampiezza(numeri(pieni.map((m) => m[i][nome])))));
      tra.push(ampiezza(numeri(giri[0].map((m) => m[nome]))));
    }
    if (numeri(tra).length) esito[nome] = { stessa: media(numeri(stessa)), tra: media(numeri(tra)) };
  }
  return esito;
}

/** file: contenuti dei file. Restituisce { conteggio: { fronte, profilo }, persone: { A: { prova, giudizi, misure } } }. */
export function analizza(file) {
  const conteggio = Object.fromEntries(["fronte", "profilo"].map((v) => [v, { serie: 0, giuste: 0, fatti: 0, contati: 0 }]));
  for (const { tipo, contati, fatti } of file) {
    const c = conteggio[TIPI[tipo].vista];
    c.serie++;
    c.giuste += contati === fatti;
    c.fatti += fatti;
    c.contati += contati;
  }
  const persone = {};
  for (const nome of [...new Set(file.map((f) => f.persona))].sort()) {
    const suoi = file.filter((f) => f.persona === nome), prova = {}, motivi = {}, giudizi = {}, misure = {};
    for (const [vista, tipo] of Object.entries(BUONI)) {
      const buoni = suoi.filter((f) => f.tipo === tipo);
      if (!buoni.length) continue;
      misure[vista] = variazioni(buoni);
      const cinque = rileggi(buoni[0]).misure.slice(0, QUANTI);
      if (cinque.length < QUANTI) { motivi[vista] = "pochi squat"; continue; }
      const { misure: valori, motivo } = valuta(cinque, vista, buoni[0].profondita);
      if (valori) prova[vista] = { profondita: buoni[0].profondita, misure: valori };
      else motivi[vista] = motivo;
    }
    for (const f of suoi) {
      const { errore } = TIPI[f.tipo], salta = f === suoi.find((x) => x.tipo === f.tipo) && !errore ? QUANTI : 0;
      const conta = (limiti) => {
        const righe = rileggi(f, { limiti }).righe.slice(salta);
        return { rep: righe.length, segnalate: righe.filter((r) => (errore ? r.esito.includes(errore) : !pulita(r))).length };
      };
      const g = { tutti: conta(limitiPer(f.profondita)), suMisura: conta(limitiPer(f.profondita, prova)) }, prima = giudizi[f.tipo];
      if (prima) for (const k of Object.keys(g)) for (const x of ["rep", "segnalate"]) g[k][x] += prima[k][x];
      giudizi[f.tipo] = g;
    }
    persone[nome] = { prova, motivi, giudizi, misure };
  }
  return { conteggio, persone };
}

function stampa({ conteggio, persone }) {
  console.log("CONTO");
  for (const [vista, { serie, giuste, fatti, contati }] of Object.entries(conteggio)) if (serie) console.log(`  ${vista}: serie giuste ${giuste} su ${serie}, squat contati ${contati} su ${fatti}`);
  for (const [nome, { prova, motivi, giudizi, misure }] of Object.entries(persone)) {
    console.log(`\nPERSONA ${nome}`);
    for (const vista of ["fronte", "profilo"]) {
      if (prova[vista]) console.log(`  prova ${vista}: riuscita`);
      else if (motivi[vista]) console.log(`  prova ${vista}: da rifare (${motivi[vista]}), restano i limiti di tutti`);
    }
    for (const [tipo, { tutti, suMisura }] of Object.entries(giudizi)) {
      const cosa = TIPI[tipo].errore ? "errori visti" : "buoni segnati sbagliati";
      console.log(`  ${TIPI[tipo].nome}: ${cosa} ${tutti.segnalate} su ${tutti.rep}, su misura ${suMisura.segnalate} su ${suMisura.rep}`);
    }
    for (const [vista, m] of Object.entries(misure)) for (const [k, { stessa, tra }] of Object.entries(m)) {
      console.log(`  ${vista}, ${k}: stessa ripetizione ±${(stessa / 2).toPrecision(2)}, tra ripetizioni ±${(tra / 2).toPrecision(2)}, rumore previsto ${MISURE[k].rumore}`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cartella = process.argv[2] ?? ".", nomi = readdirSync(cartella).filter((f) => /^raccolta-.*\.json$/i.test(f));
  if (!nomi.length) { console.error(`Nessun file raccolta-*.json in ${cartella}`); process.exit(1); }
  stampa(analizza(nomi.map((f) => JSON.parse(readFileSync(join(cartella, f), "utf8"))).filter((f) => f.formato === 1 && f.tipo in TIPI)));
}
