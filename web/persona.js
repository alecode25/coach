// Decide se la posa trovata e' davvero una persona intera. MediaPipe Pose "vede" un corpo anche
// su cani e mobili: qui servono punti del corpo credibili e la conferma del rilevatore di oggetti.
// Nessuna dipendenza dal browser.
const LATI = [[11, 23, 25, 27], [12, 24, 26, 28]]; // spalla, anca, ginocchio, caviglia
const ANIMALI = new Set(["dog", "cat", "bird", "horse", "sheep", "cow", "elephant", "bear", "zebra", "giraffe", "teddy bear"]);

const VIS_INGRESSO = 0.65; // per riconoscere la persona
const VIS_CERTA = 0.9;     // punti cosi' chiari da bastare quando il rilevatore non vede niente
const VIS_CAVIGLIA = 0.45; // per continuare a seguirla
const PUNTEGGIO_PERSONA = 0.25;
const OGNI_RICERCA = 0.35, OGNI_CONTROLLO = 2; // secondi tra due controlli del rilevatore
const SENZA_CONFERMA = 3;  // secondi di posa certa per accettarla senza rilevatore
const PERSA_DOPO = 1.5;
const PIEDI = [[27, 29, 31], [28, 30, 32]]; // caviglia, tallone, punta
const RICORDO_PERSONA = 2.5;
const AVVISO_PERSONA = 1;  // secondi senza nessuno prima di avvisare
const AVVISO_STORTO = 0.6; // secondi di telefono storto prima di avvisare
const AVVISO_PIEDI = 0.6;  // secondi senza piedi prima di avvisare: un fotogramma sbagliato non basta

const vis = (lm, i) => lm[i].visibility ?? 0;
const chiarezza = (lm) => Math.max(...LATI.map((l) => Math.min(...l.map((i) => vis(lm, i)))));
const medio = (lm, a, b, asse) => (lm[a][asse] + lm[b][asse]) / 2;

/** Una persona intera e in piedi: spalle, anche, ginocchia e caviglie visibili, in ordine e nell'immagine. */
export function interaInPiedi(lm) {
  if (chiarezza(lm) < VIS_INGRESSO) return false;
  const y = [[11, 12], [23, 24], [25, 26], [27, 28]].map(([a, b]) => medio(lm, a, b, "y"));
  if (!y.every((v, i) => !i || v > y[i - 1])) return false;
  return y[0] > 0 && y[3] < 1.03;
}

/** Almeno un piede intero (di profilo l'altro e' coperto) nell'immagine: se tagliato, la punta e' stimata sul bordo. */
export function piediVisibili(lm) {
  return PIEDI.some((p) => p.every((i) => vis(lm, i) >= VIS_CAVIGLIA && lm[i].y < 0.98 && lm[i].x > 0 && lm[i].x < 1));
}

/** Riquadro che contiene tutta la posa, in frazioni dell'immagine. */
export function riquadro(lm) {
  const xs = lm.map((p) => p.x), ys = lm.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
/** Quanta parte del riquadro piu' piccolo sta nell'altro, da 0 a 1. */
export function inComune(a, b) {
  const l = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return (Math.max(0, l) * Math.max(0, h)) / (Math.min(a.w * a.h, b.w * b.h) + 1e-9);
}

/** oggetti: [{ nome, punteggio, x, y, w, h }] in frazioni dell'immagine. */
export function giudica(lm, oggetti) {
  // Limitati all'immagine: da vicino le anche stimate finiscono sotto il bordo
  const dentro = (v) => Math.min(1, Math.max(0, v));
  const punti = [[11, 12], [23, 24]].map(([a, b]) => [dentro(medio(lm, a, b, "x")), dentro(medio(lm, a, b, "y"))]);
  const sopra = oggetti.filter((o) => punti.every(([x, y]) =>
    x > o.x - 0.05 && x < o.x + o.w + 0.05 && y > o.y - 0.05 && y < o.y + o.h + 0.05));
  const migliore = (prova) => Math.max(0, ...sopra.filter((o) => prova(o.nome)).map((o) => o.punteggio));
  const persona = migliore((n) => n === "person"), animale = migliore((n) => ANIMALI.has(n));
  if (animale > persona) return "animale";
  return persona >= PUNTEGGIO_PERSONA ? "persona" : "niente";
}

export class Guardiano {
  constructor() {
    this.personaL = -Infinity; // ultima volta in cui c'era di sicuro una persona, anche non intera
    this.senzaPiediDa = null;
    this.nessunoDa = null;
    this.stortoDa = null;
    this.azzera();
  }

  azzera() {
    this.confermata = false;
    this.inAttesa = false;   // posa credibile, manca la conferma
    this.si = 0; this.no = 0;
    this.certaDa = null;     // da quando la posa e' certa ma senza conferma
    this.vistaL = null;      // ultima volta in cui la posa era utilizzabile
    this.ultimoControllo = -Infinity;
  }

  /** Vero se conviene interrogare il rilevatore adesso. In movimento no: rallenterebbe il conteggio. */
  serveControllo(t, inMovimento) {
    if (this.confermata && inMovimento) return false;
    return t - this.ultimoControllo >= (this.confermata ? OGNI_CONTROLLO : OGNI_RICERCA);
  }

  /** Registra il parere del rilevatore. Restituisce true se la posa va abbandonata e ricercata altrove. */
  controlla(t, lm, oggetti) {
    this.ultimoControllo = t;
    const esito = giudica(lm, oggetti);
    if (esito === "persona") {
      this.no = 0;
      this.personaL = t;
      if (interaInPiedi(lm)) this.si++;
      return false;
    }
    this.si = 0;
    // Una persona gia' confermata si perde solo se al suo posto c'e' un animale o la posa e' incerta
    if (esito === "animale") this.certaDa = null;
    else if (chiarezza(lm) >= VIS_CERTA) return false;
    if (++this.no < 3) return false;
    this.azzera();
    this.ultimoControllo = t;
    return true;
  }

  /** Cosa manca per allenarsi: "piedi", "storto", "persona" o null. Da chiamare a ogni fotogramma, dopo aggiorna().
   *  storto: il telefono e' troppo inclinato. Va detto anche prima della conferma: cosi' storta il rilevatore spesso non vede la persona. */
  manca(t, lm, valida, storto) {
    const piedi = this.mancanoPiedi(t, lm);
    if (valida || this.inAttesa) this.nessunoDa = null;
    else this.nessunoDa ??= t;
    if (storto && (this.confermata || interaInPiedi(lm))) this.stortoDa ??= t;
    else if (lm && !storto) this.stortoDa = null; // senza posa per qualche istante l'avviso resta com'e'
    if (piedi) return "piedi";
    if (this.stortoDa !== null && t - this.stortoDa >= AVVISO_STORTO) return "storto";
    return this.nessunoDa !== null && t - this.nessunoDa >= AVVISO_PERSONA ? "persona" : null;
  }

  /** True se c'e' una persona ma i piedi non si vedono. */
  mancanoPiedi(t, lm) {
    if (this.confermata && this.vistaL === t) this.personaL = t;
    if (t - this.personaL > RICORDO_PERSONA || (lm && piediVisibili(lm))) { this.senzaPiediDa = null; return false; }
    if (lm) this.senzaPiediDa ??= t; // senza posa per qualche istante l'avviso resta com'e'
    return this.senzaPiediDa !== null && t - this.senzaPiediDa >= AVVISO_PIEDI;
  }

  /** Da chiamare a ogni fotogramma: true se si puo' usare la posa. */
  aggiorna(t, lm, rilevatorePronto) {
    this.inAttesa = false;
    if (this.confermata) {
      if (lm && Math.max(vis(lm, 27), vis(lm, 28)) >= VIS_CAVIGLIA) { this.vistaL = t; return true; }
      if (t - this.vistaL > PERSA_DOPO) this.azzera();
      return false;
    }
    if (!lm || !interaInPiedi(lm)) { this.si = 0; this.certaDa = null; return false; }
    if (chiarezza(lm) < VIS_CERTA) this.certaDa = null;
    else this.certaDa ??= t;
    // Senza un parere del rilevatore non si parte, finche' sta arrivando
    const daSola = rilevatorePronto && this.certaDa !== null && t - this.certaDa > SENZA_CONFERMA;
    if (this.si < 2 && !daSola) { this.inAttesa = true; return false; }
    this.confermata = true;
    this.no = 0;
    this.vistaL = t;
    return true;
  }
}

const ATTESA_VOCE = 1.5;    // secondi di avviso sullo schermo prima di dirlo
const TEMPO_PER_PIAZZARSI = 7;
const DI_NUOVO_DOPO = 5;    // secondi senza problemi prima di poter ripetere lo stesso avviso

/** Decide quando dire un avviso a voce: una volta sola finche' il problema non si risolve davvero. */
export class Annunci {
  constructor() { this.azzera(0); }
  azzera(t) {
    this.inizio = t;
    this.tipo = null; this.da = 0;
    this.beneDa = null;
    this.detti = new Set();
  }
  /** tipo: avviso sullo schermo o null. Restituisce l'avviso da dire adesso, o null. */
  aggiorna(t, tipo) {
    if (!tipo) {
      this.tipo = null;
      this.beneDa ??= t;
      if (t - this.beneDa >= DI_NUOVO_DOPO) this.detti.clear();
      return null;
    }
    this.beneDa = null;
    if (tipo !== this.tipo) { this.tipo = tipo; this.da = t; }
    if (this.detti.has(tipo) || t - this.da < ATTESA_VOCE || t - this.inizio < TEMPO_PER_PIAZZARSI) return null;
    this.detti.add(tipo);
    return tipo;
  }
}
