// Schiena curva letta dal contorno della sagoma, solo di profilo. La sagoma la calcola gia' MediaPipe insieme alla posa.
import { guardaASinistra } from "./schiena.js";

const OGNI = 0.1;          // secondi tra due letture
const DA = 0.1, A = 0.8;   // tratto di schiena guardato: 0 = spalle, 1 = anche. Piu' giu' comincia il sedere
const PASSI = 14;
const BUCO = 0.03;         // vuoti nella sagoma da ignorare, in lunghezze del busto

/** Quanto la schiena sporge in media oltre la retta tra i suoi estremi, in lunghezze del busto. Null se non si vede tutta. */
export function sporgenza(maschera, w, h, lm) {
  const medio = (a, b) => [((lm[a].x + lm[b].x) / 2) * w, ((lm[a].y + lm[b].y) / 2) * h];
  const [sx, sy] = medio(11, 12), [ax, ay] = medio(23, 24);
  const ux = ax - sx, uy = ay - sy, busto = Math.hypot(ux, uy);
  if (busto < 40) return null; // troppo lontano per leggere una curva
  // Perpendicolare al busto, dalla parte della schiena
  let nx = uy / busto, ny = -ux / busto;
  if (nx > 0 !== guardaASinistra(lm)) { nx = -nx; ny = -ny; }

  const bordo = [];
  for (let i = 0; i <= PASSI; i++) {
    const k = DA + ((A - DA) * i) / PASSI, x0 = sx + k * ux, y0 = sy + k * uy;
    let ultimo = 0;
    for (let d = 0; d < 0.9 * busto && d - ultimo <= BUCO * busto; d++) {
      const x = Math.round(x0 + d * nx), y = Math.round(y0 + d * ny);
      if (x < 0 || y < 0 || x >= w || y >= h) return null; // schiena tagliata dal bordo dell'immagine
      if (maschera[y * w + x] > 0.5) ultimo = d;
    }
    if (!ultimo) return null;
    bordo.push(ultimo / busto);
  }
  const [primo, fine] = [bordo[0], bordo[PASSI]];
  let somma = 0;
  for (let i = 1; i < PASSI; i++) somma += bordo[i] - (primo + ((fine - primo) * i) / PASSI);
  return somma / (PASSI - 1);
}

/** Legge la sagoma solo quando serve: copiarla dalla scheda grafica costa. */
export class Sagoma {
  constructor() { this.prossima = 0; }

  /** Da chiamare dentro la risposta di MediaPipe: dopo, la maschera non vale piu'. */
  leggi(t, maschera, lm) {
    if (!maschera || !lm || t < this.prossima) return null;
    this.prossima = t + OGNI;
    const copia = maschera.clone(); // quella originale non e' leggibile: WebGL da' errore e restituisce tutti zeri
    const valori = copia.getAsFloat32Array();
    copia.close();
    return sporgenza(valori, maschera.width, maschera.height, lm);
  }
}
