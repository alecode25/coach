// Disegno sul video. Di fronte lo scheletro, di profilo solo la curva della schiena e la gamba fino al piede.
// Quando ci si gira e' la stessa figura che si trasforma: i due fianchi si chiudono nella schiena, le due gambe in una.
import { ALTEZZE } from "./sagoma.js";

const ORECCHIE = [7, 8], SPALLE = [11, 12];
const GAMBE = [[23, 25, 27, 29, 31], [24, 26, 28, 30, 32]]; // anca, ginocchio, caviglia, tallone, punta
const OSSA = [[0, 1], [1, 2], [2, 3], [2, 4], [3, 4]]; // tratti di una gamba
const PUNTI = [...SPALLE, ...GAMBE.flat()];
const BIANCO = [255, 255, 255, 0.85], ACQUA = [61, 219, 228, 1];

// Secondi nella nuova vista prima di cambiare disegno: pochi se ci si e' girati nettamente, di piu' a tre quarti
const GIRATO = 0.25, INCERTO = 1.5;
const DI_FRONTE = 30, DI_PROFILO = 60; // gradi oltre i quali il giro e' netto
const PASSAGGIO = 0.8; // secondi per trasformare un disegno nell'altro
const APPARE = 0.25;   // secondi per far apparire o sparire un punto o tutto il disegno, o per cambiare gamba
const RICORDO = 1;     // secondi in cui un fotogramma senza posa non fa sparire il disegno
const VISTO = 0.5, PERSO = 0.25; // visibilita' per accendere un punto e per spegnerlo: con poca luce balla, e con una soglia sola lampeggia

const verso = (v, meta, passo) => (v < meta ? Math.min(meta, v + passo) : Math.max(meta, v - passo));
const misto = (a, b, k) => a.map((v, i) => v + k * (b[i] - v));
const dolce = (k) => k * k * k * (k * (6 * k - 15) + 10); // parte e arriva da fermo
const colore = ([r, g, b, a]) => `rgb(${r} ${g} ${b} / ${a})`;

export class Scheletro {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.azzera();
  }

  azzera() {
    this.profilo = null; // vista mostrata: null finche' non si sa
    this.quota = 0;      // 0 = disegno di fronte, 1 = di profilo
    this.lato = 0;       // gamba mostrata di profilo: 0 = sinistra, 1 = destra, in mezzo mentre cambia
    this.diversaDa = null;
    this.visti = null;   // quanto si mostra ogni punto di fronte, da 0 a 1
    this.accesi = {};    // punti da mostrare
    this.presenza = 0;   // quanto si mostra tutto il disegno, da 0 a 1
    this.lm = null;
    this.tLm = this.t = -Infinity;
    this.pulisci();
  }

  pulisci() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Segue la vista letta dal motore; durante uno squat non cambia mai. */
  aggiornaVista(t, motore) {
    if (this.profilo === null) {
      this.profilo = motore.profilo;
      this.quota = this.profilo ? 1 : 0;
      this.lato = motore.lato;
    }
    if (motore.accovacciato || motore.profilo === this.profilo) { this.diversaDa = null; return; }
    this.diversaDa ??= t;
    const netto = motore.profilo ? motore.rotazione > DI_PROFILO : motore.rotazione < DI_FRONTE;
    if (t - this.diversaDa < (netto ? GIRATO : INCERTO)) return;
    this.profilo = motore.profilo;
    this.diversaDa = null;
  }

  /** lm: posa da mostrare o null; seguita: la persona e' ancora confermata; lato: gamba piu' visibile; sagoma: vedi sagoma.js. */
  disegna(t, lm, seguita, lato, sagoma) {
    this.pulisci();
    const dt = Math.min(0.1, t - this.t);
    this.t = t;
    if (lm) { this.lm = lm; this.tLm = t; }
    this.presenza = verso(this.presenza, seguita && t - this.tLm < RICORDO ? 1 : 0, dt / APPARE);
    if (!this.presenza) return;
    lm = this.lm;
    const ok = (i) => ((this.accesi[i] = (lm[i].visibility ?? 0) > (this.accesi[i] ? PERSO : VISTO)) ? 1 : 0);
    this.visti ??= Object.fromEntries(PUNTI.map((i) => [i, ok(i)]));
    for (const i of PUNTI) this.visti[i] = verso(this.visti[i], ok(i), dt / APPARE);
    this.quota = verso(this.quota, this.profilo ? 1 : 0, dt / PASSAGGIO);
    this.lato = verso(this.lato, lato, dt / APPARE);
    const w = this.canvas.width, h = this.canvas.height;
    this._figura(lm, w, h, dolce(this.quota), this.quota > 0 ? sagoma.curva(t, lm, w, h) : null);
  }

  /** k: 0 = di fronte, 1 = di profilo. Finche' la curva non e' misurata la schiena e' una linea dritta e bianca. */
  _figura(lm, w, h, k, curva) {
    const { ctx, visti, lato, presenza } = this, s = Math.max(w, h) / 1280, misurata = curva?.alfa ?? 0;
    const punto = (i) => [lm[i].x * w, lm[i].y * h], medio = ([a, b]) => misto(punto(a), punto(b), 0.5);
    const gambe = GAMBE.map((g) => g.map(punto)), una = gambe[0].map((p, j) => misto(p, gambe[1][j], lato));
    const spalle = medio(SPALLE), anche = misto(gambe[0][0], gambe[1][0], 0.5);
    // Dalla testa all'anca, dove comincia la gamba: una linea unica fino al piede
    const schiena = [medio(ORECCHIE), ...ALTEZZE.map((x, j) => {
      const p = misto(spalle, anche, x);
      return curva ? misto(p, curva.punti[j], misurata) : p;
    }), una[0]];

    // Ogni lato del corpo va verso il disegno di profilo; quello coperto intanto svanisce.
    // Di profilo niente soglie di visibilita': accenderebbero e spegnerebbero pezzi di gamba
    const lati = [0, 1].map((q) => {
      const spalla = punto(SPALLE[q]), anca = gambe[q][0];
      return {
        fianco: schiena.map((p, j) => misto(misto(spalla, anca, j / (schiena.length - 1)), p, k)),
        gamba: gambe[q].map((p, j) => misto(p, una[j], k)),
        forza: 1 - k + k * Math.min(1, 2 * (q ? lato : 1 - lato)),
        spalla: visti[SPALLE[q]],
        punti: GAMBE[q].map((i) => visti[i] + k * (1 - visti[i])),
      };
    });

    ctx.lineCap = ctx.lineJoin = "round";
    const linea = (alfa, ...p) => {
      if (alfa <= 0) return;
      ctx.globalAlpha = alfa * presenza;
      ctx.beginPath(); ctx.moveTo(...p[0]);
      for (let i = 1; i < p.length - 2; i++) ctx.quadraticCurveTo(...p[i], ...misto(p[i], p[i + 1], 0.5));
      if (p.length > 2) ctx.quadraticCurveTo(...p.at(-2), ...p.at(-1));
      else ctx.lineTo(...p[1]);
      ctx.stroke();
    };
    const [a, b] = lati;
    ctx.strokeStyle = colore(BIANCO); ctx.lineWidth = 4 * s;
    linea((1 - k) * Math.min(a.spalla, b.spalla), a.fianco[0], b.fianco[0]);
    linea((1 - k) * Math.min(a.punti[0], b.punti[0]), a.gamba[0], b.gamba[0]);
    for (const { gamba, forza, punti } of lati) {
      for (const [i, j] of OSSA) linea(forza * Math.min(punti[i], punti[j]), gamba[i], gamba[j]);
    }
    ctx.strokeStyle = colore(misto(BIANCO, ACQUA, k * misurata)); ctx.lineWidth = (4 + 3 * k * misurata) * s;
    for (const { fianco, forza, spalla, punti } of lati) {
      const visto = Math.min(spalla, punti[0]);
      linea(forza * (visto + k * (1 - visto)), ...fianco);
    }

    ctx.fillStyle = colore(ACQUA);
    const pallino = (alfa, p) => {
      if (alfa <= 0) return;
      ctx.globalAlpha = alfa * presenza;
      ctx.beginPath(); ctx.arc(...p, 6.5 * s, 0, 7); ctx.fill();
    };
    for (const { fianco, gamba, forza, spalla, punti } of lati) {
      pallino((1 - k) * spalla, fianco[0]);
      gamba.forEach((p, j) => pallino(forza * punti[j], p));
    }
    ctx.globalAlpha = 1;
  }
}
