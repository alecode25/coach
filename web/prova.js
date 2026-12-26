// Gli squat di prova: da cinque squat fatti bene si ricavano i valori di chi si allena, da cui limiti.js calcola i limiti su misura.
// Si salvano i valori e non i limiti: se un giorno le regole cambiano non serve rifare la prova. Non si aggiornano mai da soli:
// se la tecnica peggiora piano piano, l'app deve accorgersene.
import { CONTROLLI } from "./controlli.js";
import { MISURE, limitiPer, oltreSicurezza } from "./limiti.js";
import { mediana } from "./ritmo.js";

const CHIAVE = "squat_prova";
export const QUANTI = 5;
const MINIMO = 3; // squat in cui una misura si deve vedere: con meno, per quella restano i limiti di tutti
// Quanto possono distare dal valore di mezzo i quattro squat tenuti, in gradi. Nei video veri di una persona sola si arriva a 6 il ginocchio e a 5
// la schiena: oltre il doppio non si sa quale sia lo squat vero. Le altre misure, se ballano, allargano solo il margine. Provvisori
const REGOLARE = { angolo: 12, schiena: 10 };

const vista = (v) => v.filter(Number.isFinite);

/** Toglie lo squat piu' diverso dagli altri, guardando tutte le misure insieme e pesandole con il loro rumore. */
export function togliDiverso(squat) {
  const nomi = Object.keys(MISURE).filter((n) => vista(squat.map((s) => s[n])).length >= MINIMO);
  const meta = Object.fromEntries(nomi.map((n) => [n, mediana(vista(squat.map((s) => s[n])))]));
  const distanza = (s) => nomi.reduce((d, n) => d + (Number.isFinite(s[n]) ? Math.abs(s[n] - meta[n]) / MISURE[n].rumore : 0), 0);
  const diverso = squat.reduce((a, b) => (distanza(b) > distanza(a) ? b : a));
  return squat.filter((s) => s !== diverso);
}

/** squat: le misure di ogni ripetizione, come le da' il motore; vista: "fronte" o "profilo".
 *  Restituisce { misure: { nome: { valore, scarto } } }, oppure { motivo }: "diversi", o il nome della misura fuori dai limiti di sicurezza. */
export function valuta(squat, lato, profondita) {
  const tenuti = togliDiverso(squat), misure = {};
  for (const nome of Object.keys(MISURE)) {
    const v = vista(tenuti.map((s) => s[nome]));
    if (v.length < MINIMO) continue;
    const valore = mediana(v);
    misure[nome] = { valore, scarto: Math.max(...v.map((x) => Math.abs(x - valore))) };
  }
  if (Object.entries(REGOLARE).some(([nome, massimo]) => misure[nome]?.scarto > massimo)) return { motivo: "diversi" };
  // Una prova fatta male diventerebbe il riferimento
  const motivo = Object.keys(misure).find((nome) => oltreSicurezza(nome, misure[nome].valore, lato, profondita));
  return motivo ? { motivo } : { misure };
}

// Misure con cui si decide ogni controllo, dalla piu' importante
const DA = {
  "POCO PROFONDO": ["angolo"], "SCHIENA TROPPO INCLINATA": ["schiena"], "GINOCCHIA IN DENTRO": ["ginocchio", "valgo"],
  "TALLONI SOLLEVATI": ["tallone"], "SCHIENA CURVA": ["sporgenza"], "TESTA TROPPO BASSA": ["collo"],
};
/** Come cambiano i limiti di un lato dopo la prova: [["profondità", "come per tutti"], ...]. Solo i controlli misurati. */
export function cambi(prove, lato, profondita) {
  const suoi = limitiPer(profondita, prove)[lato], tutti = limitiPer(profondita)[lato], { misure } = prove[lato];
  return Object.entries(DA).filter(([, nomi]) => nomi.some((n) => misure[n])).map(([errore, nomi]) => {
    const spostato = nomi.map((n) => MISURE[n].verso * ([suoi[n]].flat()[0] - [tutti[n]].flat()[0]) / MISURE[n].rumore).find((d) => Math.abs(d) > 0.1) ?? 0;
    return [CONTROLLI[errore], spostato > 0 ? "limite più largo" : spostato < 0 ? "limite più severo" : "come per tutti"];
  });
}

/** { fronte?: { quando, profondita, misure }, profilo? } */
export function leggiProva() {
  try {
    const p = JSON.parse(localStorage.getItem(CHIAVE)) ?? {}, buona = {};
    for (const lato of ["fronte", "profilo"]) {
      const { quando, profondita, misure } = p[lato] ?? {};
      const intere = misure && Object.entries(misure).every(([n, m]) => n in MISURE && Number.isFinite(m?.valore) && Number.isFinite(m.scarto));
      if (intere && Number.isFinite(quando)) buona[lato] = { quando, profondita, misure };
    }
    return buona;
  } catch { return {}; } // illeggibile: valgono i limiti di tutti
}
export function salvaProva(prova) {
  try { localStorage.setItem(CHIAVE, JSON.stringify(prova)); } catch { /* memoria non disponibile */ }
}
