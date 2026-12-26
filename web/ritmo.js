// Ritmo delle ripetizioni: quanto durano discesa e risalita, e se verso la fine della serie si rallenta o si scende meno.
// Logica pura, senza dipendenze dalla pagina.

// Quote della discesa tra cui si misura: 0 = in piedi, 1 = punto piu' basso. Non fino in cima e in fondo, dove ci si muove appena;
// in risalita la ripetizione viene contata poco dopo 0.4, il resto non si aspetta
const GIU = [0.1, 0.9], SU = [0.9, 0.4];
const BUCO = 0.25; // secondi senza fotogrammi: oltre, il tempo non e' affidabile
// Squat giusti nei video veri: discesa tra 0.30 e 0.65 secondi, mai due di fila sotto questa. Provvisoria
const DISCESA_VELOCE = 0.35;
// Tra due squat la velocita' cambia anche del 30% senza stanchezza: si confrontano gruppi, non squat singoli
const MINIMO = 6, GRUPPO = 3;
const RALLENTA = 30, SCENDE_MENO = 15; // percentuale e gradi del ginocchio: provvisorie

export const mediana = (v) => {
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** traccia: [secondi, gradi del ginocchio] di ogni fotogramma, da poco prima di scendere a quando la ripetizione e' contata.
 *  inPiedi: gradi del ginocchio in piedi. Restituisce { discesa, risalita } in secondi e { velocita } in gradi al secondo; null se non misurati. */
export function tempi(traccia, inPiedi) {
  let fondo = 0;
  traccia.forEach((p, i) => { if (p[1] < traccia[fondo][1]) fondo = i; });
  const piega = inPiedi - traccia[fondo]?.[1], sceso = (gradi) => (inPiedi - gradi) / piega;
  /** Quando si passa da una quota, andando dal punto piu' basso indietro (-1) o avanti (1) nel tempo. */
  const passa = (quota, verso) => {
    for (let i = fondo; traccia[i + verso]; i += verso) {
      const [t, a] = traccia[i], [u, b] = traccia[i + verso];
      if (Math.abs(u - t) > BUCO) return NaN;
      if (sceso(b) <= quota) return t + ((u - t) * (sceso(a) - quota)) / (sceso(a) - sceso(b));
    }
    return NaN;
  };
  const discesa = passa(GIU[1], -1) - passa(GIU[0], -1), risalita = passa(SU[1], 1) - passa(SU[0], 1);
  return {
    discesa: discesa > 0 ? discesa : null,
    risalita: risalita > 0 ? risalita : null,
    velocita: risalita > 0 ? ((SU[0] - SU[1]) * piega) / risalita : null,
  };
}

export const troppoVeloce = (r) => typeof r.discesa_s === "number" && r.discesa_s < DISCESA_VELOCE;

/** Segni di stanchezza in una serie: { piuLente (%), menoProfonde (gradi) }, 0 se non c'e' un calo netto; null se non ce n'e' nessuno. */
export function stanchezza(serie) {
  const stesse = serie.filter((r) => r.vista === serie.at(-1).vista); // di fronte e di profilo le misure non si confrontano
  const calo = (campo, quanto) => {
    const v = stesse.map((r) => r[campo]).filter(Number.isFinite);
    if (v.length < MINIMO) return 0;
    const n = Math.max(GRUPPO, Math.floor(v.length / 3));
    return Math.round(quanto(mediana(v.slice(0, n)), mediana(v.slice(-n))));
  };
  const lente = calo("risalita_gradi_s", (prima, dopo) => 100 * (1 - dopo / prima)), alte = calo("min_knee_angle", (prima, dopo) => dopo - prima);
  const piuLente = lente >= RALLENTA ? lente : 0, menoProfonde = alte >= SCENDE_MENO ? alte : 0;
  return piuLente || menoProfonde ? { piuLente, menoProfonde } : null;
}

/** "Verso la fine risalivi il 35% più piano e piegavi le ginocchia 16 gradi in meno." */
export const descrivi = ({ piuLente, menoProfonde }) => `Verso la fine ${[
  piuLente && `risalivi il ${piuLente}% più piano`, menoProfonde && `piegavi le ginocchia ${menoProfonde} gradi in meno`,
].filter(Boolean).join(" e ")}.`;

/** Velocita' in risalita di ogni ripetizione, in percentuale delle prime tre viste dallo stesso lato; null se non misurata. */
export function velocitaRelativa(reps) {
  const base = {};
  for (const r of reps) if (Number.isFinite(r.risalita_gradi_s)) (base[r.vista] ??= []).push(r.risalita_gradi_s);
  return reps.map((r) => (Number.isFinite(r.risalita_gradi_s) ? (100 * r.risalita_gradi_s) / mediana(base[r.vista].slice(0, GRUPPO)) : null));
}
