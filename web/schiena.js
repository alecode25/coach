// Curvatura della schiena, solo di profilo: da davanti il modello non e' affidabile e non viene mai interrogato.
// Il modello (YOLOv8n-pose, 4 punti da testa a bacino) gira in un worker, cosi' non rallenta il conteggio.
export const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist";
export const MODELLO = "modelli/schiena-1.onnx"; // resta in cache: a ogni nuovo training cambiare il numero
export const LATO = 416; // pixel dell'immagine quadrata letta dal modello

const CONFIDENZA = 0.4;
const OGNI = 0.1;    // secondi tra due misure; di piu' se il dispositivo e' lento
const TIENI = 2.5;   // secondi senza misure prima che la linea svanisca: un telefono lento ne fa anche una al secondo
const SVANISCE = 0.3, SCIVOLA = 0.12; // secondi per apparire o sparire, e per raggiungere una misura nuova
const LONTANO = 0.6; // scarto massimo da spalle e anche di MediaPipe, in lunghezze del busto
const CORPO = [0, 7, 8, 11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];

const medio = (lm, a, b, w, h) => [((lm[a].x + lm[b].x) / 2) * w, ((lm[a].y + lm[b].y) / 2) * h];

/** Quadrato attorno alla persona, in pixel: { x, y, lato }. */
export function inquadra(lm, w, h) {
  const xs = CORPO.map((i) => lm[i].x * w), ys = CORPO.map((i) => lm[i].y * h);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const lato = 1.25 * Math.max(x1 - x0, y1 - y0);
  return { x: (x0 + x1 - lato) / 2, y: (y0 + y1 - lato) / 2, lato };
}

/** Uscita del modello [17, n]: riquadro, confidenza, poi x, y e visibilita' dei 4 punti. Restituisce il migliore. */
export function leggi(dati, n) {
  let j = 0;
  for (let i = 1; i < n; i++) if (dati[4 * n + i] > dati[4 * n + j]) j = i;
  return {
    conf: dati[4 * n + j],
    punti: [0, 1, 2, 3].map((k) => [dati[(5 + 3 * k) * n + j], dati[(6 + 3 * k) * n + j]]),
  };
}

/** Gradi di piega nella zona lombare: 0 = dritta, positivi = ingobbita, negativi = inarcata. */
export function piega([, torace, lombi, bacino], guardaASinistra) {
  const ux = lombi[0] - torace[0], uy = lombi[1] - torace[1], vx = bacino[0] - lombi[0], vy = bacino[1] - lombi[1];
  const gradi = (Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180) / Math.PI;
  return guardaASinistra ? gradi : -gradi;
}

/** Verso della persona, da naso rispetto alle orecchie e punte rispetto ai talloni. */
export function guardaASinistra(lm) {
  return lm[0].x - (lm[7].x + lm[8].x) / 2 + (lm[31].x + lm[32].x - lm[29].x - lm[30].x) / 2 < 0;
}

/** Punti rispetto al segmento spalle-anche (spalle = 0, anche = 1): cosi' seguono il corpo tra una misura e l'altra. */
export function aggancia(punti, lm, w, h) {
  const s = medio(lm, 11, 12, w, h), a = medio(lm, 23, 24, w, h);
  const dx = a[0] - s[0], dy = a[1] - s[1], q = dx * dx + dy * dy + 1e-6;
  return punti.map(([x, y]) => [((x - s[0]) * dx + (y - s[1]) * dy) / q, ((y - s[1]) * dx - (x - s[0]) * dy) / q]);
}
export function sgancia(relativi, lm, w, h) {
  const s = medio(lm, 11, 12, w, h), a = medio(lm, 23, 24, w, h);
  const dx = a[0] - s[0], dy = a[1] - s[1];
  return relativi.map(([u, v]) => [s[0] + u * dx - v * dy, s[1] + u * dy + v * dx]);
}

export class Schiena {
  /** misura(gradi) viene chiamata a ogni lettura riuscita. */
  constructor(misura) {
    this.misura = misura;
    this.worker = null;
    this.pronto = false;
    this.tentata = false; // se il modello non si carica si riprova al prossimo allenamento
    this.richiesta = null;
    this.prossima = 0; // istante della prossima misura
    this.azzera();
  }

  azzera() {
    this.ultima = null;   // { t, relativi }
    this.mostrata = null; // punti disegnati, in viaggio verso l'ultima misura
    this.alfa = 0;
    this.tCurva = -Infinity;
    if (this.richiesta) this.richiesta.annullata = true;
  }

  nuovoAllenamento() {
    this.azzera();
    if (!this.worker) this.tentata = false;
  }

  _avvia() {
    this.tentata = true;
    const rotta = (e) => {
      console.warn("Curvatura della schiena non disponibile:", e.message ?? e);
      this.worker?.terminate();
      this.worker = this.richiesta = null;
      this.pronto = false;
    };
    try {
      this.worker = new Worker(new URL("schiena-worker.js", import.meta.url), { type: "module" });
    } catch (e) { rotta(e); return; }
    this.worker.onerror = rotta;
    this.worker.onmessage = ({ data }) => {
      if (data.errore) rotta(data.errore);
      else if (data.pronto) this.pronto = true;
      else this._risposta(data);
    };
    const tela = document.createElement("canvas");
    tela.width = tela.height = LATO;
    this.ctx = tela.getContext("2d", { willReadFrequently: true });
  }

  /** Da chiamare solo di profilo. Se il worker e' ancora occupato il fotogramma si salta. */
  guarda(t, video, lm) {
    if (!this.worker && !this.tentata) this._avvia();
    if (!this.pronto || this.richiesta || t < this.prossima) return;
    const w = video.videoWidth, h = video.videoHeight, { x, y, lato } = inquadra(lm, w, h), k = LATO / lato;
    this.ctx.fillStyle = "rgb(114 114 114)"; // il grigio usato nel training fuori dall'immagine
    this.ctx.fillRect(0, 0, LATO, LATO);
    this.ctx.drawImage(video, -x * k, -y * k, w * k, h * k);
    const { buffer } = this.ctx.getImageData(0, 0, LATO, LATO).data;
    this.richiesta = { t, lm, w, h, x, y, k, partita: performance.now() };
    this.worker.postMessage(buffer, [buffer]);
  }

  _risposta({ conf, punti }) {
    const r = this.richiesta;
    this.richiesta = null;
    // Al massimo meta' del tempo di un core: su un telefono lento si misura meno spesso
    this.prossima = r.t + Math.max(OGNI, (2 * (performance.now() - r.partita)) / 1000);
    if (r.annullata || conf < CONFIDENZA) return;
    const veri = punti.map(([px, py]) => [px / r.k + r.x, py / r.k + r.y]);
    const relativi = aggancia(veri, r.lm, r.w, r.h);
    // Torace e bacino lontani da quelli di MediaPipe: e' un'altra persona o un abbaglio
    if (Math.hypot(...relativi[1]) > LONTANO || Math.hypot(relativi[3][0] - 1, relativi[3][1]) > LONTANO) return;
    this.ultima = { t: r.t, relativi };
    this.misura(piega(veri, guardaASinistra(r.lm)));
  }

  /** Curva da disegnare sulla posa attuale: { punti in pixel, alfa }, o null. Appare, si muove e svanisce senza scatti. */
  curva(t, lm, w, h) {
    const dt = Math.min(0.1, t - this.tCurva), viva = this.ultima && t - this.ultima.t < TIENI;
    this.tCurva = t;
    this.alfa = Math.min(1, Math.max(0, this.alfa + (viva ? dt : -dt) / SVANISCE));
    if (!this.alfa) { this.mostrata = null; return null; }
    const k = 1 - Math.exp(-dt / SCIVOLA), meta = this.ultima.relativi;
    this.mostrata = (this.mostrata ?? meta).map((p, i) => p.map((v, j) => v + k * (meta[i][j] - v)));
    return { punti: sgancia(this.mostrata, lm, w, h), alfa: this.alfa };
  }
}
