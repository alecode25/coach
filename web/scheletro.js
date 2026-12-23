// Disegno sul video. Di fronte lo scheletro, di profilo solo la curva della schiena e la gamba fino al piede.
const PUNTI = [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const LINEE = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32]];
const GAMBE = [[23, 25, 27, 29, 31], [24, 26, 28, 30, 32]]; // anca, ginocchio, caviglia, tallone, punta
const ACQUA = "#3ddbe4", BIANCO = "rgb(255 255 255 / .85)";

const GIRATO = 0.6;      // secondi nella nuova vista prima di cambiare disegno
const DISSOLVENZA = 0.3; // secondi per passare da un disegno all'altro
const RICORDO = 0.5;     // di profilo, secondi in cui un fotogramma senza posa non fa sparire il disegno

const verso = (v, meta, passo) => (v < meta ? Math.min(meta, v + passo) : Math.max(meta, v - passo));
const misto = (a, b, k) => [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];

export class Scheletro {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.azzera();
  }

  azzera() {
    this.profilo = null; // vista mostrata: null finche' non si sa
    this.quota = 0;      // 0 = disegno di fronte, 1 = di profilo
    this.lato = 0;       // gamba mostrata: 0 = sinistra, 1 = destra, in mezzo mentre cambia
    this.diversaDa = null;
    this.lm = null;
    this.tLm = this.t = -Infinity;
    this.pulisci();
  }

  pulisci() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Segue la vista della calibrazione, che non cambia a ogni fotogramma. Restituisce true quando si passa al profilo. */
  aggiornaVista(t, motore) {
    const ora = (motore.baseline ?? motore).profilo;
    if (this.profilo === null) {
      this.profilo = ora;
      this.quota = ora ? 1 : 0;
      this.lato = motore.lato;
      return ora;
    }
    if (ora === this.profilo) { this.diversaDa = null; return false; }
    this.diversaDa ??= t;
    if (t - this.diversaDa < GIRATO) return false;
    this.profilo = ora;
    this.diversaDa = null;
    return ora;
  }

  /** lm: posa da mostrare o null; seguita: la persona e' ancora confermata; lato: gamba piu' visibile; schiena: vedi schiena.js. */
  disegna(t, lm, seguita, lato, schiena) {
    this.pulisci();
    const dt = Math.min(0.1, t - this.t);
    this.t = t;
    if (lm) { this.lm = lm; this.tLm = t; } else if (seguita && this.profilo && t - this.tLm < RICORDO) lm = this.lm;
    if (!lm || !seguita) return;
    this.quota = verso(this.quota, this.profilo ? 1 : 0, dt / DISSOLVENZA);
    this.lato = verso(this.lato, lato, dt / DISSOLVENZA);
    const { ctx } = this, w = this.canvas.width, h = this.canvas.height, s = Math.max(w, h) / 1280;
    ctx.lineCap = ctx.lineJoin = "round";
    if (this.quota < 1) { ctx.globalAlpha = 1 - this.quota; this._fronte(lm, w, h, s); }
    if (this.quota > 0) this._profilo(lm, w, h, s, schiena.curva(t, lm, w, h));
    ctx.globalAlpha = 1;
  }

  _fronte(lm, w, h, s) {
    const { ctx } = this, ok = (i) => (lm[i].visibility ?? 0) > 0.5;
    ctx.strokeStyle = BIANCO; ctx.lineWidth = 4 * s;
    for (const [a, b] of LINEE) {
      if (ok(a) && ok(b)) {
        ctx.beginPath(); ctx.moveTo(lm[a].x * w, lm[a].y * h); ctx.lineTo(lm[b].x * w, lm[b].y * h); ctx.stroke();
      }
    }
    ctx.fillStyle = ACQUA;
    for (const i of PUNTI) {
      if (ok(i)) { ctx.beginPath(); ctx.arc(lm[i].x * w, lm[i].y * h, 6.5 * s, 0, 7); ctx.fill(); }
    }
  }

  /** Senza soglie di visibilita': accenderebbero e spegnerebbero pezzi di gamba. */
  _profilo(lm, w, h, s, curva) {
    const { ctx } = this;
    const punto = (i) => [lm[i].x * w, lm[i].y * h];
    const [anca, ginocchio, caviglia, tallone, punta] = GAMBE[0].map((_, k) => misto(punto(GAMBE[0][k]), punto(GAMBE[1][k]), this.lato));
    // La gamba parte da dove finisce la schiena: una linea unica dalla testa al piede
    const inizio = curva ? misto(anca, curva.punti[3], curva.alfa) : anca;
    ctx.globalAlpha = this.quota;
    ctx.strokeStyle = BIANCO; ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.moveTo(...inizio);
    for (const p of [ginocchio, caviglia, tallone, punta, caviglia]) ctx.lineTo(...p);
    ctx.stroke();
    if (curva) {
      const [a, b, c, d] = curva.punti;
      ctx.globalAlpha = this.quota * curva.alfa;
      ctx.strokeStyle = ACQUA; ctx.lineWidth = 7 * s;
      ctx.beginPath(); ctx.moveTo(...a); ctx.quadraticCurveTo(...b, ...misto(b, c, 0.5)); ctx.quadraticCurveTo(...c, ...d); ctx.stroke();
      ctx.globalAlpha = this.quota;
    }
    ctx.fillStyle = ACQUA;
    for (const p of [inizio, ginocchio, caviglia, tallone, punta]) { ctx.beginPath(); ctx.arc(...p, 6.5 * s, 0, 7); ctx.fill(); }
  }
}
