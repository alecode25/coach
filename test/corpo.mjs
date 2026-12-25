// Corpo finto per le prove: 33 punti come quelli di MediaPipe, in metri, con l'origine tra le caviglie.
// Usato anche dentro Chrome (app.test.mjs): nessuna dipendenza da Node.
const GRADI = Math.PI / 180, TIBIA = 0.42, FEMORE = 0.42, BUSTO = 0.5;
export const IN_PIEDI = 172; // gradi del ginocchio

/** ginocchio: angolo della gamba d'appoggio; altro: angolo dell'altra gamba; gesto: "squat", "piede" (piegato dietro)
 *  o "ginocchio" (alzato davanti); ruota: 0 = di fronte, 90 = di profilo; testa: gradi in avanti rispetto alla schiena;
 *  schiena: gradi di cui il busto e' inclinato in avanti; tibia: gradi di cui e' inclinata la tibia; ginocchia: metri di cui il sinistro e il destro si spostano verso sinistra. */
export function corpo({ ginocchio = IN_PIEDI, altro = ginocchio, gesto = "squat", ruota = 90, testa = 0, schiena = (180 - ginocchio) / 4, tibia = (180 - ginocchio) / 2, ginocchia = [0, 0] } = {}) {
  const c = Math.cos(ruota * GRADI), s = Math.sin(ruota * GRADI);
  const punti = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.95 }));
  // a = avanti, y = verso il basso, lato = verso la sinistra di chi si allena
  const metti = (i, [a, y], lato) => { punti[i] = { x: lato * c + a * s, y, z: lato * s - a * c, visibility: 0.95 }; };
  const avanti = tibia * GRADI, dietro = (180 - ginocchio - tibia) * GRADI, inclina = schiena * GRADI;
  const gin = [TIBIA * Math.sin(avanti), -TIBIA * Math.cos(avanti)];
  const anca = [gin[0] - FEMORE * Math.sin(dietro), gin[1] - FEMORE * Math.cos(dietro)];
  const spalla = [anca[0] + BUSTO * Math.sin(inclina), anca[1] - BUSTO * Math.cos(inclina)];
  let gin2 = gin, piede2 = [0, 0];
  if (gesto === "piede") {
    const a = (180 - altro) * GRADI;
    gin2 = [anca[0] + 0.05, anca[1] + FEMORE * 0.99];
    piede2 = [gin2[0] - TIBIA * Math.sin(a), gin2[1] + TIBIA * Math.cos(a)];
  } else if (gesto === "ginocchio") {
    const a = Math.max(0, IN_PIEDI - altro) * GRADI;
    gin2 = [anca[0] + FEMORE * Math.sin(a), anca[1] + FEMORE * Math.cos(a)];
    piede2 = [gin2[0], gin2[1] + TIBIA];
  }
  const collo = inclina + testa * GRADI;
  const orecchio = [spalla[0] + 0.2 * Math.sin(collo), spalla[1] - 0.2 * Math.cos(collo)];
  metti(0, [orecchio[0] + 0.12 * Math.cos(collo), orecchio[1] + 0.12 * Math.sin(collo) + 0.02], 0);
  for (const [d, lato, g, p] of [[0, 0.15, gin2, piede2], [1, -0.15, gin, [0, 0]]]) {
    metti(7 + d, orecchio, lato * 0.5);
    metti(11 + d, spalla, lato * 1.2);
    metti(23 + d, anca, lato * 0.7);
    metti(25 + d, g, lato + ginocchia[d]);
    metti(27 + d, p, lato);
    metti(29 + d, [p[0] - 0.05, p[1] + 0.05], lato);
    metti(31 + d, [p[0] + 0.15, p[1] + 0.05], lato);
  }
  return punti;
}

/** Quanto si e' scesi all'istante t, da 0 a 1: fermi in piedi per i primi secondi, poi una ripetizione dopo l'altra. */
export const discesa = (t, fermo = 3, durata = 3) => (t < fermo ? 0 : (1 - Math.cos(((t - fermo) * 2 * Math.PI) / durata)) / 2);

/** Il corpo nell'immagine, senza prospettiva. */
export const piatta = (punti, aspect = 1) =>
  punti.map(({ x, y, visibility }) => ({ x: 0.5 + (x * 0.4) / aspect, y: 0.8 + y * 0.4, visibility }));
