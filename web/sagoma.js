// La schiena vista di profilo, letta dal contorno della sagoma che MediaPipe calcola insieme alla posa.
// Da una sola lettura vengono la linea disegnata sul video e il giudizio "schiena curva".
const OGNI = 0.1;          // secondi tra due letture: copiare la sagoma dalla scheda grafica costa
const DA = 0.1, A = 0.8;   // tratto di schiena guardato: 0 = spalle, 1 = anche. Piu' giu' comincia il sedere
const PASSI = 14;
const BUCO = 0.03;         // vuoti nella sagoma da ignorare, in lunghezze del busto
const GRADINO = 0.08;      // salto tra due altezze vicine, in lunghezze del busto: e' il bordo di uno zaino, non una schiena
const RIENTRO = 0.05;      // la linea sta appena dentro il corpo, in lunghezze del busto
const TIENI = 1;           // secondi senza letture prima che la linea svanisca
const SVANISCE = 0.3, SCIVOLA = 0.12; // secondi per apparire o sparire, e per raggiungere una lettura nuova

const LETTE = Array.from({ length: PASSI + 1 }, (_, i) => DA + ((A - DA) * i) / PASSI);
// Pochi punti, ognuno media di tre letture: la linea resta morbida anche dove la sagoma e' sporca
const CENTRI = [1, 4, 7, 10, 13];
/** Altezze dei punti della linea lungo il busto, dalle spalle (0) alle anche (1). */
export const ALTEZZE = CENTRI.map((i) => LETTE[i]);

/** Verso della persona, da naso rispetto alle orecchie e punte rispetto ai talloni. */
export function guardaASinistra(lm) {
  return lm[0].x - (lm[7].x + lm[8].x) / 2 + (lm[31].x + lm[32].x - lm[29].x - lm[30].x) / 2 < 0;
}

/** Punto medio delle spalle e vettore da li' alle anche, in pixel. */
function asse(lm, w, h) {
  const medio = (a, b) => [((lm[a].x + lm[b].x) / 2) * w, ((lm[a].y + lm[b].y) / 2) * h];
  const [sx, sy] = medio(11, 12), [ax, ay] = medio(23, 24);
  return [sx, sy, ax - sx, ay - sy];
}

/** Distanza del contorno dal busto a ogni altezza, in lunghezze del busto: positiva da un lato, negativa dall'altro.
 *  Null se la schiena non si vede tutta, o se la copre uno zaino. */
export function contorno(maschera, w, h, lm) {
  const [sx, sy, ux, uy] = asse(lm, w, h), busto = Math.hypot(ux, uy);
  if (busto < 40) return null; // troppo lontano per leggere una curva
  // Perpendicolare al busto, dalla parte della schiena
  const lato = uy > 0 === guardaASinistra(lm) ? 1 : -1;
  const nx = (lato * uy) / busto, ny = (-lato * ux) / busto;

  const bordo = [];
  for (const k of LETTE) {
    const x0 = sx + k * ux, y0 = sy + k * uy;
    let ultimo = 0;
    for (let d = 0; d < 0.9 * busto && d - ultimo <= BUCO * busto; d++) {
      const x = Math.round(x0 + d * nx), y = Math.round(y0 + d * ny);
      if (x < 0 || y < 0 || x >= w || y >= h) return null; // schiena tagliata dal bordo dell'immagine
      if (maschera[y * w + x] > 0.5) ultimo = d;
    }
    const distanza = (lato * ultimo) / busto;
    if (!ultimo || (bordo.length && Math.abs(distanza - bordo.at(-1)) > GRADINO)) return null;
    bordo.push(distanza);
  }
  return bordo;
}

/** Quanto la schiena sporge in media oltre la retta tra i suoi estremi, in lunghezze del busto. */
export function sporgenza(bordo) {
  const lato = Math.sign(bordo[0]), primo = bordo[0], fine = bordo[PASSI];
  let somma = 0;
  for (let i = 1; i < PASSI; i++) somma += bordo[i] - (primo + ((fine - primo) * i) / PASSI);
  return (lato * somma) / (PASSI - 1);
}

/** Le due misure che servono al motore: quanto sporge e quanto e' lontana in media dall'asse del busto, in lunghezze del busto.
 *  La seconda dice se tra la schiena e il contorno c'e' della stoffa. */
export const misura = (bordo) => ({ sporge: sporgenza(bordo), spessore: bordo.reduce((s, v) => s + Math.abs(v), 0) / bordo.length });

export class Sagoma {
  constructor() { this.azzera(); }

  azzera() {
    this.prossima = 0;    // istante della prossima lettura
    this.ultima = null;   // { t, linea }
    this.mostrata = null; // linea disegnata, in viaggio verso l'ultima lettura
    this.alfa = 0;
    this.tCurva = -Infinity;
  }

  /** Restituisce la misura() della schiena, o null se non si e' letto. Va chiamata dentro la risposta di MediaPipe: dopo, la maschera non vale piu'. */
  leggi(t, maschera, lm) {
    if (!maschera || !lm || t < this.prossima) return null;
    this.prossima = t + OGNI;
    const copia = maschera.clone(); // quella originale non e' leggibile: WebGL da' errore e restituisce tutti zeri
    const valori = copia.getAsFloat32Array();
    copia.close();
    const bordo = contorno(valori, maschera.width, maschera.height, lm);
    if (!bordo) return null;
    this.ultima = { t, linea: CENTRI.map((i) => (bordo[i - 1] + bordo[i] + bordo[i + 1]) / 3) };
    return misura(bordo);
  }

  /** Linea della schiena sulla posa attuale: { punti in pixel, alfa }, o null. Appare, si muove e svanisce senza scatti. */
  curva(t, lm, w, h) {
    const dt = Math.min(0.1, t - this.tCurva), viva = this.ultima && t - this.ultima.t < TIENI;
    this.tCurva = t;
    this.alfa = Math.min(1, Math.max(0, this.alfa + (viva ? dt : -dt) / SVANISCE));
    if (!this.alfa) { this.mostrata = null; return null; }
    const k = 1 - Math.exp(-dt / SCIVOLA), meta = this.ultima.linea;
    this.mostrata = (this.mostrata ?? meta).map((v, i) => v + k * (meta[i] - v));
    const [sx, sy, ux, uy] = asse(lm, w, h);
    const punti = this.mostrata.map((v, i) => {
      const d = v - Math.sign(v) * RIENTRO;
      return [sx + ALTEZZE[i] * ux + d * uy, sy + ALTEZZE[i] * uy - d * ux];
    });
    return { punti, alfa: this.alfa };
  }
}
