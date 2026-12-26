// Motore biomeccanico dello squat: porting di squat_engine.py.
// Nessuna dipendenza dal browser: riceve i landmark e restituisce stato e feedback.
import { guardaASinistra } from "./sagoma.js";
import { CONTROLLI, PERFETTO, SENZA_ERRORI, VISIBILI } from "./controlli.js";
import { tempi, troppoVeloce } from "./ritmo.js";

// ---------- Utilita' vettoriali ----------
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const norm = (a) => Math.sqrt(dot(a, a));
const clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const mean = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const meanVec = (vs) => vs[0].map((_, k) => mean(vs.map((v) => v[k])));
const medianVec = (vs) => vs[0].map((_, k) => median(vs.map((v) => v[k])));

function angle3d(a, b, c) {
  const ba = sub(a, b);
  const bc = sub(c, b);
  const cos = dot(ba, bc) / (norm(ba) * norm(bc) + 1e-6);
  return (Math.acos(clip(cos, -1, 1)) * 180) / Math.PI;
}

// ---------- One Euro Filter (anti-tremolio) ----------
class OneEuroFilter {
  constructor(t0, x0, minCutoff = 1.2, beta = 0.05, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = [...x0];
    this.dxPrev = x0.map(() => 0);
    this.tPrev = t0;
  }
  _alpha(te, cutoff) {
    const r = 2 * Math.PI * cutoff * te;
    return r / (r + 1);
  }
  call(t, x) {
    const te = t - this.tPrev;
    if (te <= 1e-6) return this.xPrev;
    const aD = this._alpha(te, this.dCutoff);
    const dx = x.map((v, i) => (v - this.xPrev[i]) / te);
    const dxHat = dx.map((v, i) => aD * v + (1 - aD) * this.dxPrev[i]);
    const xHat = x.map((v, i) => {
      const a = this._alpha(te, this.minCutoff + this.beta * Math.abs(dxHat[i]));
      return a * v + (1 - a) * this.xPrev[i];
    });
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    this.tPrev = t;
    return xHat;
  }
}

// ---------- Costanti ----------
// Indici MediaPipe per lato (0 = sinistro, 1 = destro)
const NASO = 0, ORECCHIO = [7, 8], SPALLA = [11, 12], ANCA = [23, 24], GINOCCHIO = [25, 26];
const CAVIGLIA = [27, 28], TALLONE = [29, 30], PUNTA = [31, 32];
export const INDICI = [NASO, ORECCHIO, SPALLA, ANCA, GINOCCHIO, CAVIGLIA, TALLONE, PUNTA].flat();

// Tallone su rispetto a quando si sta in piedi, tenuto per almeno un terzo del tempo passato in basso. Di fronte la misura e' grossolana:
// nei video veri, con i talloni a terra, arriva a 0.04 con la luce e a 0.06 con poca luce. Nessun video di talloni alzati davvero: provvisoria
const SOGLIA_TALLONE_M = 0.06;
const RIPOSO = 1; // secondi in piedi, prima di ogni ripetizione, da cui si riprende lo zero di talloni e ginocchia
const OGNI_PIANO = 3; // ripetizioni tra due "scendi piu' piano": non e' un errore, non va ripetuto ogni volta
// Quanto scendere: gradi al ginocchio, oppure altezza delle anche sopra le ginocchia (metri).
// Di profilo MediaPipe legge le gambe piu' dritte del vero, di fronte l'angolo viene dal bacino: con questi gradi si arriva alla stessa altezza.
// Nei video veri di una persona il bacino e' sceso, dai due lati, del 22% della gamba (mezzo) e del 28% (parallelo). Provvisorie
const PROFONDITA = {
  mezzo: { fronte: [103, 0.07], profilo: [110, 0.07] },
  parallelo: { fronte: [93, 0.04], profilo: [100, 0.07] }, // cosce quasi parallele a terra
};
const MEMORIA_CALIB = 6; // secondi
// Gradi: oltre si chiede di raddrizzare il telefono. Sotto si corregge sempre, anche di poco: ignorare le pendenze
// piccole somma il loro errore a quello della lettura, circa 3 gradi, e uno squat giusto puo' risultare sbagliato
const PENDENZA_MASSIMA = 20;
const SPOSTATO = 2; // gradi: se la pendenza cambia di piu' il telefono e' stato mosso. Due letture della stessa stanza differiscono di meno
const CONTROLLO = 0.5; // secondi tra due letture della pendenza
const GIRATO = [5, 3]; // letto dal corpo: gradi minimi, e quanto possono differire tibie, cosce e busto
const PIEGA_MINIMA = 40; // gradi del ginocchio in meno di quando si sta in piedi: sotto non e' una ripetizione
const DURATA_MINIMA = 0.4; // secondi: uno squat svelto ne dura circa 0.5 tra discesa e risalita
const SOGLIA_VALGO = 0.82;
// Ginocchio rispetto alla punta del piede, di fronte, in lunghezze della gamba: negativo = verso l'interno.
// Dai video e dagli allenamenti veri: squat giusti fino a -0.126, uno a -0.159 dopo una calibrazione al buio; ginocchio che cede da -0.19 in giu'.
// In mezzo, e con poca luce ci finisce anche chi cede, non si giudica: ne' errore ne' "perfetto"
const SOGLIA_GINOCCHIO = -0.17, GINOCCHIO_INCERTO = -0.13;
const PIEDE = 0.2; // dalla caviglia alla punta, in lunghezze della gamba
const ROTAZIONE_GINOCCHIO = 35; // gradi: oltre, le ginocchia non si giudicano
const SCESO = 0.15; // lunghezze della gamba: da qui in giu' si giudicano ginocchia e schiena
const SOGLIA_SCHIENA_DEG = 8.0;
// Testa e collo piegati in avanti rispetto al busto, in piu' di quando si sta in piedi. Chi guarda avanti scende sotto zero
const SOGLIA_COLLO_DEG = 15;
// Schiena curva: sporgenza media del contorno (sagoma.js), in lunghezze del busto. Dai video veri: dritta fino a 0.006, curva da 0.019
const SOGLIA_SPORGENZA = 0.013;
// Una maglia larga sporge come una schiena curva, ma e' lontana dal busto gia' da fermi. Chi si curva invece si allontana dal busto scendendo,
// tra 0.040 e 0.155 nei video veri. La stoffa che si gonfia scendendo si allontana di piu', o arriva quasi sempre oltre 0.41. Una sola persona
// curva e personaggi 3D: soglie provvisorie. Una maglia appena larga puo' ancora ingannare
const SPESSORE_CRESCE = [0.035, 0.16], SPESSORE_MASSIMO = 0.41; // lunghezze del busto
const COLLO_IN_PIEDI = [0, 20]; // chi si calibra guardando in basso non sposta il riferimento oltre questi valori
const MUSO_MINIMO = 0.09; // naso-orecchie rispetto al busto: sotto, il viso e' girato verso la fotocamera
// Se una gamba si piega e il bacino non scende e' un piede alzato. Negli squat veri il calo e' almeno quello previsto dal ginocchio
const CALO_MINIMO = 0.5;
const CALO_IN_PIEDI = 0.08; // lunghezze della gamba: sotto, si e' ancora in piedi qualunque cosa dica il ginocchio
// Di fronte MediaPipe la profondita' la indovina: puo' leggere 135 gradi con le ginocchia a 80. Il bacino che scende invece si vede.
const CALO_CREDIBILE = [0.06, 0.16]; // lunghezze della gamba: sotto non conta, sopra decide il bacino
const FERMO = { secondi: 0.5, calo: 0.03 }; // bacino fermo: si muove meno di cosi', in lunghezze della gamba

const FRASI_ERRORI = {
  "POCO PROFONDO": "Scendi di più",
  "TALLONI SOLLEVATI": "Tieni i talloni a terra",
  "GINOCCHIA IN DENTRO": "Spingi le ginocchia in fuori",
  "SCHIENA CURVA": "Tieni il petto più alto, schiena più dritta",
  "SCHIENA TROPPO INCLINATA": "Tieni il petto più alto, schiena più dritta",
  "TESTA TROPPO BASSA": "Tieni la testa in linea con la schiena",
};

// Clip vocali corrispondenti (vedi voce.js)
const CLIP_ERRORI = {
  "POCO PROFONDO": "profondo",
  "TALLONI SOLLEVATI": "talloni",
  "GINOCCHIA IN DENTRO": "ginocchia",
  "SCHIENA CURVA": "schiena",
  "SCHIENA TROPPO INCLINATA": "schiena",
  "TESTA TROPPO BASSA": "testa",
};

// Se gli errori sono piu' d'uno si dice solo il primo di questa lista: prima la sicurezza
const PRIORITA = ["SCHIENA CURVA", "SCHIENA TROPPO INCLINATA", "TESTA TROPPO BASSA", "GINOCCHIA IN DENTRO", "TALLONI SOLLEVATI", "POCO PROFONDO"];

// Tono del messaggio: l'interfaccia decide i colori
const TONI = { calibra: "calibra", ok: "ok", errore: "errore", avviso: "avviso", lavoro: "lavoro" };

/** Quanto sono ruotate anche e spalle: 0 = di fronte, 90 = di profilo. p3: punti [x, y, z] nello spazio. */
export function gradiDiLato(p3) {
  const [dx, , dz] = [0, 1, 2].map((k) => Math.abs(p3[23][k] - p3[24][k]) + Math.abs(p3[11][k] - p3[12][k]));
  return (Math.atan2(dz, dx) * 180) / Math.PI;
}

/** Gradi di cui e' inclinata la linea da meta' piede alle spalle: per chi sta in piedi fa da filo a piombo.
 *  La schiena da sola non va bene: chi sta curvo la tiene inclinata anche da fermo. */
function filoAPiombo(p2) {
  const [px, py] = meanVec([...TALLONE, ...PUNTA].map((i) => p2[i])), [sx, sy] = meanVec(SPALLA.map((i) => p2[i]));
  return (Math.atan2(sx - px, py - sy) * 180) / Math.PI;
}

/** Direzione di tibie, cosce e busto nell'immagine, in gradi. */
function direzioni(p2) {
  const [c, g, a, s] = [CAVIGLIA, GINOCCHIO, ANCA, SPALLA].map((l) => meanVec(l.map((i) => p2[i])));
  return [[c, g], [g, a], [a, s]].map(([da, verso]) => (Math.atan2(verso[0] - da[0], da[1] - verso[1]) * 180) / Math.PI);
}

/** Vero se il telefono e' troppo storto per correggere le misure. lm: landmark immagine di chi sta in piedi. */
export const troppoStorto = (lm, aspect) => Math.abs(filoAPiombo(lm.map(({ x, y }) => [x * aspect, y]))) > PENDENZA_MASSIMA;

export class SquatEngine {
  /** Callback opzionali fornite dall'app: parla(testo, clip), salva(riga) e arrivato(t), chiamata mentre si scende, appena si e'
   *  alla profondita' scelta; t e' l'istante del fotogramma. verticale(lm, atteso) legge dalla stanza di quanti gradi e' storto
   *  il telefono, vicino a quelli attesi, o null se non si capisce (verticale.js). profondita: "mezzo" o "parallelo". */
  constructor({ parla = () => {}, salva = () => {}, arrivato = () => {}, verticale = () => null, profondita = "mezzo" } = {}) {
    this.parla = parla;
    this.salva = salva;
    this.arrivato = arrivato;
    this.verticale = verticale;
    this.profondita = profondita in PROFONDITA ? profondita : "mezzo";
    this.repCount = 0;
    this._azzeraRitmo();
    this.profilo = false;
    this.rotazione = 0; // gradi: 0 = di fronte, 90 = di profilo
    this.lato = 0; // lato piu visibile, usato di profilo
    this.ultimoT = null;
    this.filtri = new Map();
    this.resetCalibration();
  }

  resetCalibration(testo = "RESTA FERMO IN PIEDI (Calibrazione...)") {
    this.state = "CALIBRATING"; // CALIBRATING -> IDLE -> DISCESA -> RISALITA
    this.calibBuffer = [];
    this.passati = []; // misure di chi e' gia' partito prima della calibrazione
    this.baseline = null;
    this.pendenza = 0; // gradi di cui il telefono e' storto, letti durante la calibrazione e poi ricontrollati
    this.storto = false; // troppo per correggere
    this.sospetto = null; // nuova pendenza letta una volta sola, da confermare
    this.fermoDa = null; // in attesa, da quando il bacino non si muove
    this.piccoRiposo = 0; // angolo massimo da quando e' in attesa
    this.riposo = []; // ultime misure in attesa, vedi _riprendiZero
    this.calo = 0;
    this.scie = []; // [t, altezza del bacino] dell'ultimo mezzo secondo
    this.dirittoDa = null;
    this.cambioVistaDa = null;
    this.feedbackText = testo;
    this.feedbackTono = TONI.calibra;
  }

  /** Riparte da zero ripetizioni; si ricalibra perche' nel recupero ci si sposta. */
  nuovaSerie() {
    this.repCount = 0;
    this._azzeraRitmo();
    this.ultimoT = null;
    this.filtri.clear();
    this.resetCalibration();
  }

  _azzeraRitmo() {
    this.veloci = 0; // ripetizioni di fila con la discesa troppo veloce
    this.dettoPiano = -Infinity; // a quale ripetizione lo si e' detto
  }

  _filtra(chiave, t, valore, beta) {
    let f = this.filtri.get(chiave);
    if (!f) {
      f = new OneEuroFilter(t, valore, 1.5, beta);
      this.filtri.set(chiave, f);
    }
    return f.call(t, valore);
  }

  _aggiornaVista(p3, vis) {
    this.rotazione = gradiDiLato(p3);
    // Due soglie diverse, per non saltare avanti e indietro
    this.profilo = this.rotazione > (this.profilo ? 40 : 55);

    const punteggio = [0, 1].map((i) =>
      [ANCA, GINOCCHIO, CAVIGLIA, TALLONE, PUNTA].reduce((s, g) => s + vis[g[i]], 0));
    if ((this.state === "CALIBRATING" || this.state === "IDLE") &&
        punteggio[1 - this.lato] > punteggio[this.lato] + 0.3) {
      this.lato = 1 - this.lato;
    }
  }

  /** t in secondi; lm3d: world landmarks {x,y,z}; lm2d: landmark immagine {x,y,visibility}; aspect = larghezza/altezza;
   *  dorso: misura() della schiena in questo fotogramma (sagoma.js), null se non letta. */
  update(t, lm3d, lm2d, aspect, dorso = null) {
    // Persona persa per piu di un secondo
    if (this.ultimoT !== null && t - this.ultimoT > 1.0) {
      this.filtri.clear();
      if (this.state === "RISALITA" && this._risalitaAvanzata()) {
        this._chiudiRep(t); // si e' girato/uscito a rep finita: valuta comunque
      } else if (this.state === "DISCESA" || this.state === "RISALITA") {
        this.state = "IDLE";
        this.piccoRiposo = 0;
      }
    }
    this.ultimoT = t;

    const vis = {}, p3 = {}, p2 = {};
    for (const i of INDICI) {
      vis[i] = lm2d[i].visibility ?? 0;
      p3[i] = this._filtra(`3d${i}`, t, [lm3d[i].x, lm3d[i].y, lm3d[i].z], 2.0);
      p2[i] = this._filtra(`2d${i}`, t, [lm2d[i].x * aspect, lm2d[i].y], 5.0);
    }

    this._aggiornaVista(p3, vis);
    const letto = { t, p3, p2, vis, lm2d, dorso, rotazione: this.rotazione };
    let [, ginocchio, ...altre] = this._misure(letto);
    if (this.state === "CALIBRATING") {
      this._calibra(letto, ginocchio, altre.at(-1));
      return ginocchio;
    }
    const corpo = altre.at(-1);
    this.calo = this._calo(corpo);
    if (this._restaInPiedi(t, ginocchio, corpo)) return ginocchio;
    ginocchio = this._ginocchioVisto(ginocchio, corpo);
    // Anche in DISCESA: girandosi il ginocchio cambia di 20 gradi senza piegarsi, e sembra l'inizio di uno squat
    if ((this.state === "IDLE" || this.state === "DISCESA") && this._vistaCambiata(t, ginocchio)) {
      this.resetCalibration("VISTA CAMBIATA: resta fermo un secondo");
      return ginocchio;
    }
    this._macchinaAStati(t, ginocchio, ...altre);
    this._ricontrollaPendenza(letto);
    return ginocchio;
  }

  /** Punti come li vedrebbe un telefono dritto. */
  _raddrizza(punti) {
    const g = (this.pendenza * Math.PI) / 180, c = Math.cos(g), s = Math.sin(g);
    return Object.fromEntries(Object.entries(punti).map(([i, [x, y, ...z]]) => [i, [c * x + s * y, c * y - s * x, ...z]]));
  }

  /** Misure di un fotogramma, nell'ordine in cui le riceve _macchinaAStati. */
  _misure({ t, vis, lm2d, dorso, rotazione, ...letto }) {
    const p3 = this._raddrizza(letto.p3), p2 = this._raddrizza(letto.p2);
    const lati = this.profilo ? [this.lato] : [0, 1];

    const ginocchio = mean(lati.map((i) => angle3d(p3[ANCA[i]], p3[GINOCCHIO[i]], p3[CAVIGLIA[i]])));
    const media = (g) => meanVec(lati.map((i) => p3[g[i]]));
    const anche = media(ANCA), spalle = media(SPALLA);
    const schiena = angle3d(spalle, anche, [anche[0], anche[1] - 1, anche[2]]);
    const hipKnee = media(GINOCCHIO)[1] - anche[1];

    const larghezza = (g) => Math.hypot(p3[g[0]][0] - p3[g[1]][0], p3[g[0]][2] - p3[g[1]][2]);
    const valgo = larghezza(GINOCCHIO) / (larghezza(CAVIGLIA) + 1e-6);

    // Talloni: differenza verticale punta-tallone nell'immagine, solo per i piedi visibili.
    // Di profilo i landmark del piede sono instabili: serve una visibilita' alta.
    const vmin = this.profilo ? 0.7 : 0.5;
    const piedi = {};
    for (const i of [0, 1]) {
      const intero = Math.max(lm2d[TALLONE[i]].y, lm2d[PUNTA[i]].y) < 0.99; // tagliato dal bordo: MediaPipe lo inventa
      if (intero && Math.min(vis[TALLONE[i]], vis[PUNTA[i]]) > vmin) piedi[i] = p2[PUNTA[i]][1] - p2[TALLONE[i]][1];
    }

    const corpo = {
      anca: (p2[23][1] + p2[24][1]) / 2,
      piede: Math.max(p2[27][1], p2[28][1]), // quello a terra, se l'altro e' alzato
      spalle: norm(sub(p2[11], p2[12])),
      dorso: this.profilo ? dorso : null,
      ginocchia: this.profilo || rotazione > ROTAZIONE_GINOCCHIO ? [] : this._ginocchia(p2, vis, lm2d),
      collo: this.profilo ? this._collo(p2, guardaASinistra(lm2d)) : null,
    };

    return [t, ginocchio, schiena, hipKnee, valgo, piedi, lati, corpo];
  }

  /** Per ogni gamba [i, fuori, punta]: quanto ginocchio e punta del piede stanno in fuori rispetto ad anca e caviglia. */
  _ginocchia(p2, vis, lm2d) {
    return [0, 1].filter((i) => vis[PUNTA[i]] > 0.5 && lm2d[PUNTA[i]].y < 0.99).map((i) => {
      const [h, k, c, p] = [ANCA, GINOCCHIO, CAVIGLIA, PUNTA].map((g) => p2[g[i]]);
      const esterno = Math.sign(h[0] - p2[ANCA[1 - i]][0]);
      const linea = h[0] + ((k[1] - h[1]) / (c[1] - h[1] + 1e-6)) * (c[0] - h[0]);
      return [i, esterno * (k[0] - linea), esterno * (p[0] - c[0])];
    });
  }

  /** Gradi di testa e collo in avanti rispetto al busto, di profilo: 0 = in linea, positivi = mento verso il petto. */
  _collo(p2, aSinistra) {
    const verso = aSinistra ? -1 : 1;
    const medio = ([a, b]) => [(p2[a][0] + p2[b][0]) / 2, (p2[a][1] + p2[b][1]) / 2];
    const spalle = medio(SPALLA), anche = medio(ANCA), orecchie = medio(ORECCHIO), naso = p2[NASO];
    const inAvanti = (da, a) => Math.atan2(verso * (a[0] - da[0]), da[1] - a[1]);
    const busto = inAvanti(anche, spalle);
    const gradi = (x) => (Math.atan2(Math.sin(x - busto), Math.cos(x - busto)) * 180) / Math.PI;
    const collo = gradi(inAvanti(spalle, orecchie));
    if (norm(sub(naso, orecchie)) < MUSO_MINIMO * norm(sub(spalle, anche))) return collo;
    return (collo + gradi(inAvanti(orecchie, naso) - Math.PI / 2)) / 2; // il viso guarda a 90 gradi dal collo
  }

  _calibra(letto, ginocchio, corpo) {
    const { t, p3, p2 } = letto;
    const lungh = (p, a, b, i) => norm(sub(p[a[i]], p[b[i]]));
    const x = {
      letto, t, ginocchio, corpo,
      femore: mean([0, 1].map((i) => lungh(p3, ANCA, GINOCCHIO, i))),
      tibia: mean([0, 1].map((i) => lungh(p3, GINOCCHIO, CAVIGLIA, i))),
      tibia2d: [0, 1].map((i) => lungh(p2, GINOCCHIO, CAVIGLIA, i)),
      caviglia: this.profilo ? p2[CAVIGLIA[this.lato]] : meanVec([p2[27], p2[28]]),
    };

    // Chi si sposta sta ancora prendendo posto: si ricomincia. Chi fa squat tiene i piedi fermi
    const primo = this.passati[0];
    if (primo && (primo.profilo !== this.profilo ||
        norm(sub(x.caviglia, primo.caviglia)) > 0.35 * mean(primo.tibia2d))) this.passati = [];
    x.profilo = this.profilo;
    this.passati.push(x);
    while (t - this.passati[0].t > MEMORIA_CALIB) this.passati.shift();

    // Fermo in piedi. Da una fotocamera vera le gambe tese misurano spesso 155-165 gradi: conta che siano ferme
    const angoli = this.calibBuffer.map((y) => y.ginocchio).concat(ginocchio);
    if (ginocchio <= 150 || Math.max(...angoli) - Math.min(...angoli) > 8) this.calibBuffer.length = 0;
    if (ginocchio > 150) this.calibBuffer.push(x);
    const b = this.calibBuffer;
    if (b.length >= 8 && t - b[0].t >= 1.2) {
      if (!this._fissaBase(b)) { b.shift(); return; }
      this.feedbackText = "CALIBRATO! Inizia lo Squat";
      this.feedbackTono = TONI.ok;
      this.parla("Ci siamo, inizia pure", ["via"]);
      return;
    }

    // Gia' in movimento: appena si vede una vera discesa si usano i momenti in piedi appena passati
    const alto = Math.max(...this.passati.map((y) => y.ginocchio));
    if (alto <= 150) return;
    const dritti = this.passati.filter((y) => y.ginocchio > Math.max(150, alto - 8));
    if (dritti.length < 4 || this._ginocchioVisto(ginocchio, corpo, this._inPiedi(dritti)) > alto - 45) return;
    const passati = this.passati;
    if (!this._fissaBase(dritti)) { this.passati = []; return; }
    this.feedbackText = "CALIBRATO! Inizia lo Squat";
    this.feedbackTono = TONI.ok;
    // Cosi' conta anche la rep in corso; i movimenti fatti per mettersi in posizione non si commentano
    this.rilettura = true;
    for (const [t, ginocchio, ...m] of passati.map((y) => this._misure(y.letto))) this._macchinaAStati(t, this._ginocchioVisto(ginocchio, m.at(-1)), ...m);
    this.rilettura = false;
  }

  /** Legge la pendenza del telefono dalla stanza, o se non si capisce da chi sta in piedi; false se e' troppa per correggerla. */
  _leggiPendenza(b) {
    const corpo = median(b.map((x) => filoAPiombo(x.letto.p2)));
    const gradi = this.verticale(b.at(-1).letto.lm2d, corpo) ?? corpo;
    this.storto = Math.abs(gradi) > PENDENZA_MASSIMA;
    if (this.storto) return false;
    this.pendenza = gradi;
    this.direzioni = medianVec(b.map((x) => direzioni(x.letto.p2)));
    this.prossimoControllo = b.at(-1).t + CONTROLLO;
    return true;
  }

  /** Due volte al secondo: se il telefono e' stato spostato corregge la pendenza, senza fermare la serie. */
  _ricontrollaPendenza(letto) {
    const { t, p2, lm2d } = letto;
    if (t < this.prossimoControllo) return;
    this.prossimoControllo = t + CONTROLLO;
    // Il corpo dice di quanto e' girata l'immagine solo da fermo
    const fermo = this.fermoDa !== null && t - this.fermoDa >= FERMO.secondi;
    const giri = fermo ? direzioni(p2).map((g, i) => g - this.direzioni[i]) : [0], giro = median(giri);
    // Se la stanza non risponde decide lui, ma solo se e' girato tutto insieme: chi si piega muove busto e gambe in modo diverso
    const intero = Math.abs(giro) > GIRATO[0] && giri.every((g) => Math.abs(g - giro) < GIRATO[1]);
    const gradi = this.verticale(lm2d, this.pendenza + giro) ?? this.pendenza + (intero ? giro : 0);
    const prima = this.sospetto, cambio = gradi - this.pendenza;
    this.sospetto = Math.abs(cambio) > SPOSTATO ? gradi : null;
    if (this.sospetto === null || prima === null || Math.abs(gradi - prima) > SPOSTATO) return; // servono due letture uguali di fila
    if (Math.abs(gradi) > PENDENZA_MASSIMA) { this.resetCalibration(); return; } // la calibrazione chiede di raddrizzarlo
    const anca = () => this._misure(letto).at(-1).anca, vecchia = anca();
    this.pendenza = gradi;
    this.sospetto = null;
    this.direzioni = this.direzioni.map((g) => g + cambio);
    this.baseline.anca += anca() - vecchia;
    this.scie = [];
    this.riposo = [];
    if (this.state === "IDLE") return;
    this.spostato = true; // le inclinazioni misurate fin qui, in questa ripetizione, non valgono
    this.maxTorsoLeanExcess = 0;
    this.ultimi.schiena = [];
  }

  /** Ginocchio e posizione del corpo di chi sta in piedi: da qui si misura quanto scende il bacino. */
  _inPiedi(b) {
    return {
      ginocchio: median(b.map((x) => x.ginocchio)),
      anca: median(b.map((x) => x.corpo.anca)),
      gamba: median(b.map((x) => x.corpo.piede - x.corpo.anca)),
      spalle: median(b.map((x) => x.corpo.spalle)),
      profilo: this.profilo,
    };
  }

  /** Fissa i riferimenti da chi sta in piedi; false se il telefono e' troppo storto per misurare. */
  _fissaBase(b) {
    if (!this._leggiPendenza(b)) return false;
    b = b.map((x) => { // solo adesso si sa di quanto raddrizzare
      const [, , , , valgo, piedi, , corpo] = this._misure(x.letto);
      return { ...x, valgo, piedi, corpo };
    });
    const femoreTibia = median(b.map((x) => x.femore / (x.tibia + 1e-6)));
    const talloni = {};
    for (const i of [0, 1]) {
      const valori = b.filter((x) => i in x.piedi).map((x) => x.piedi[i]);
      if (valori.length) talloni[i] = median(valori);
    }
    const spessori = b.filter((x) => x.corpo.dorso).map((x) => x.corpo.dorso.spessore);
    this.baseline = {
      ...this._inPiedi(b),
      talloni,
      maxLean: 38 + clip((femoreTibia - 1) * 25, 0, 15),
      valgo: median(b.map((x) => x.valgo)),
      tibia: median(b.map((x) => x.tibia)),
      tibia2d: medianVec(b.map((x) => x.tibia2d)),
      collo: this.profilo ? clip(median(b.map((x) => x.corpo.collo)), ...COLLO_IN_PIEDI) : null,
      spessore: spessori.length ? median(spessori) : null,
    };
    this.state = "IDLE";
    this.piccoRiposo = 0;
    this.passati = [];
    this.calibBuffer = [];
    return true;
  }

  /** Vero mentre si e' scesi in uno squat, non mentre ci si gira o ci si sistema. */
  get accovacciato() {
    return (this.state === "DISCESA" || this.state === "RISALITA") && this.calo >= CALO_IN_PIEDI;
  }

  _vistaCambiata(t, ginocchio) {
    if (this.profilo === this.baseline.profilo ||
        (ginocchio < this.baseline.ginocchio - 12 && this.calo >= CALO_IN_PIEDI)) {
      this.cambioVistaDa = null;
      return false;
    }
    if (this.cambioVistaDa === null) this.cambioVistaDa = t;
    return t - this.cambioVistaDa > 1.0;
  }

  _risalitaAvanzata() {
    // Almeno meta' della risalita fatta: la rep si puo' valutare
    const escursione = this.baseline.ginocchio - this.minKneeAngle;
    return this.picco > this.minKneeAngle + 0.5 * escursione;
  }

  _macchinaAStati(t, ginocchio, schiena, hipKnee, valgo, piedi, lati, corpo) {
    const inPiedi = this.baseline.ginocchio;
    const sogliaInizio = inPiedi - 20;

    if (this.state === "IDLE") {
      // Serve anche una vera discesa: chi sta ancora finendo di risalire non inizia una nuova rep
      this.piccoRiposo = Math.max(this.piccoRiposo, ginocchio);
      this.riposo.push({ t, ginocchio, valgo, piedi });
      while (t - this.riposo[0].t > RIPOSO) this.riposo.shift();
      if (ginocchio < sogliaInizio && ginocchio < this.piccoRiposo - 10) {
        const prima = this.riposo.slice(0, -1).map((x) => [x.t, x.ginocchio]);
        this._riprendiZero(sogliaInizio);
        this._iniziaRep(t, ginocchio);
        this.traccia = prima; // la discesa era gia' cominciata
      } else {
        // Basta un passo per cambiare queste: seguono anche chi non tende del tutto le gambe, ma non chi sta gia' scendendo
        const fermo = ginocchio > sogliaInizio && this._bacinoFermo(t, corpo);
        if (fermo) this._seguiCorpo(corpo, 0.2);
        if (fermo) this.baseline.spessore ??= corpo.dorso?.spessore ?? null; // non letto durante la calibrazione
        this.fermoDa = fermo ? this.fermoDa ?? t : null;
        return;
      }
    }

    this.traccia.push([t, ginocchio]);
    if (ginocchio < this.minKneeAngle) {
      this.minKneeAngle = ginocchio;
      this.bottomHipKneeDiff = hipKnee;
    }
    this._misura(ginocchio, schiena, valgo, piedi, lati, corpo);
    const escursione = inPiedi - this.minKneeAngle;

    if (this.state === "DISCESA") {
      // Una volta sola, e non per un piede alzato o un movimento che poi non si conta
      if (!this.segnalata && this._profondo(this.bottomHipKneeDiff, this.minKneeAngle) && this._piegato() && this._bacinoSceso()) {
        this.segnalata = true;
        this.arrivato(t);
      }
      // Risalita confermata: 8 gradi sopra il minimo, per due fotogrammi di fila
      this.confermeSu = ginocchio > this.minKneeAngle + 8 ? this.confermeSu + 1 : 0;
      if (this.confermeSu >= 2) {
        this.state = "RISALITA";
        this.picco = ginocchio;
        this.tProgresso = t;
        this.angoloProgresso = ginocchio;
        this.tRisalita = t;
        this.feedbackText = "SPINTA...";
      }
      return;
    }

    // RISALITA: la rep finisce al 75% della risalita, o se ti fermi, senza aspettare le gambe tese
    if (ginocchio > this.angoloProgresso + 2) { // sta ancora salendo, anche se lentamente
      this.tProgresso = t;
      this.angoloProgresso = ginocchio;
    }
    this.picco = Math.max(this.picco, ginocchio);
    const sogliaFine = Math.max(Math.min(inPiedi - 15, this.minKneeAngle + 0.75 * escursione), sogliaInizio + 3);
    const fermo = t - this.tProgresso > 0.7 && this._risalitaAvanzata();
    const troppoLunga = t - this.tRisalita > 5.0;
    if (ginocchio >= sogliaFine || fermo || troppoLunga) {
      this._chiudiRep(t);
    } else if (ginocchio < this.picco - 20) {
      // Ridiscesa senza essere risalito del tutto
      if (this.picco > this.minKneeAngle + 0.6 * escursione) {
        this._chiudiRep(t);
        this._iniziaRep(t, ginocchio);
      } else {
        this.state = "DISCESA";
        this.confermeSu = 0;
      }
    }
  }

  /** Talloni e ginocchia di com'erano in piedi un attimo fa. Quelli della calibrazione possono essere sbagliati, per esempio se c'era poca luce,
   *  e resterebbero sbagliati per tutta la serie. */
  _riprendiZero(sogliaInizio) {
    const alto = Math.max(...this.riposo.map((x) => x.ginocchio)), dritti = this.riposo.filter((x) => x.ginocchio > alto - 8);
    this.riposo = [];
    if (alto <= sogliaInizio || dritti.length < 3) return;
    this.baseline.valgo = median(dritti.map((x) => x.valgo));
    for (const i of [0, 1]) {
      const valori = dritti.filter((x) => i in x.piedi).map((x) => x.piedi[i]);
      if (valori.length >= 3) this.baseline.talloni[i] = median(valori);
    }
  }

  _iniziaRep(t, ginocchio) {
    this.confermeSu = 0;
    this.fermoDa = null;
    this.state = "DISCESA";
    this.segnalata = false; // gia' detto che si e' scesi abbastanza
    this.spostato = false; // il telefono si e' mosso durante la ripetizione
    this.inizioRep = t;
    this.minKneeAngle = ginocchio;
    this.picco = ginocchio;
    this.bottomHipKneeDiff = 1.0;
    this.alzate = [];
    this.traccia = []; // per i tempi, vedi ritmo.js
    this.minKneeAnkleRatio = 1.0;
    this.maxTorsoLeanExcess = 0;
    this.maxCalo = 0;
    this.colli = [];
    this.ginocchia = [[], []];
    this.dorsi = [];
    this.fotogrammi = this.piediVisti = 0;
    this.ultimi = { valgo: [], schiena: [], calo: [] };
    this.feedbackText = "DISCESA...";
    this.feedbackTono = TONI.lavoro;
  }

  _stabile(nome, valore, n = 3) {
    // Mediana degli ultimi n valori: pochi fotogrammi sbagliati non contano
    const coda = this.ultimi[nome];
    coda.push(valore);
    if (coda.length > n) coda.splice(0, coda.length - n);
    return coda.length === n ? median(coda) : null;
  }

  /** Quanto e' sceso il bacino, in lunghezze della gamba: nell'immagine e rispetto al piede a terra. */
  _calo(corpo, base = this.baseline) {
    const { anca, gamba, spalle, profilo } = base;
    // Di fronte, chi si allontana rimpicciolisce tutto, spalle comprese: quello non e' scendere
    const scala = profilo ? 1 : Math.min(1, corpo.spalle / (spalle + 1e-6));
    return Math.min(corpo.anca - anca, gamba - (corpo.piede - corpo.anca) / (scala + 1e-6)) / (gamba + 1e-6);
  }

  /** Angolo del ginocchio, corretto di fronte con quanto e' sceso davvero il bacino. */
  _ginocchioVisto(ginocchio, corpo, base = this.baseline) {
    if (this.profilo || base.profilo) return ginocchio;
    const calo = this._calo(corpo, base), [da, a] = CALO_CREDIBILE;
    const k = clip((calo - da) / (a - da), 0, 1), peso = k * k * (3 - 2 * k);
    if (!peso) return ginocchio;
    // La distanza anca-caviglia va come il seno di mezzo angolo del ginocchio
    const seno = (1 - calo) * Math.sin((base.ginocchio * Math.PI) / 360);
    const dalBacino = (Math.asin(clip(seno, 0, 1)) * 360) / Math.PI;
    return ginocchio + peso * Math.min(0, dalBacino - ginocchio);
  }

  _seguiCorpo(corpo, quanto) {
    const b = this.baseline;
    b.anca += quanto * (corpo.anca - b.anca);
    b.gamba += quanto * (corpo.piede - corpo.anca - b.gamba);
    b.spalle += quanto * (corpo.spalle - b.spalle);
  }

  /** True se il bacino non si e' mosso nell'ultimo mezzo secondo. Da chiamare a ogni fotogramma in attesa. */
  _bacinoFermo(t, corpo) {
    const s = this.scie;
    s.push([t, corpo.anca]);
    while (t - s[0][0] > FERMO.secondi) s.shift();
    const y = s.map((p) => p[1]);
    return Math.max(...y) - Math.min(...y) < FERMO.calo * this.baseline.gamba;
  }

  /** Chi si e' spostato con le gambe dritte puo' sembrare sceso: se resta fermo cosi' un secondo, si riparte da li'. */
  _restaInPiedi(t, ginocchio, corpo) {
    if (this.state !== "DISCESA" || this.baseline.profilo) { this.dirittoDa = null; return false; }
    if (!this._bacinoFermo(t, corpo) || ginocchio < this.baseline.ginocchio - 8) { this.dirittoDa = null; return false; }
    this.dirittoDa ??= t;
    if (t - this.dirittoDa < 1) return false;
    this._seguiCorpo(corpo, 1);
    this.state = "IDLE";
    this.piccoRiposo = 0;
    this.feedbackText = "CALIBRATO! Inizia lo Squat";
    this.feedbackTono = TONI.ok;
    return true;
  }

  _misura(ginocchio, schiena, valgo, piedi, lati, corpo) {
    this.fotogrammi++;
    const alzate = lati.filter((i) => i in piedi && i in this.baseline.talloni)
      .map((i) => (piedi[i] - this.baseline.talloni[i]) / (this.baseline.tibia2d[i] + 1e-6));
    if (alzate.length) this.piediVisti++;
    const calo = this._stabile("calo", this._calo(corpo));
    // Solo vicino al punto piu' basso: se il ginocchio si piega in un momento e il bacino scende in un altro, non e' uno squat
    if (calo !== null && ginocchio < this.minKneeAngle + 10) this.maxCalo = Math.max(this.maxCalo, calo);
    if (calo > SCESO) {
      if (corpo.dorso) this.dorsi.push(corpo.dorso);
      if (alzate.length) this.alzate.push(mean(alzate) * this.baseline.tibia);
      // Un ginocchio piegato sporge in avanti: in linea col piede deve andare in fuori quanto la punta, in proporzione
      const avanti = 0.5 * Math.sqrt(1 - (1 - calo) ** 2) / PIEDE;
      for (const [i, fuori, punta] of corpo.ginocchia) this.ginocchia[i].push((fuori - avanti * punta) / this.baseline.gamba);
    }
    if (corpo.collo !== null) this.colli.push(corpo.collo);
    // Le ginocchia in dentro si vedono solo di fronte
    if (!this.profilo) {
      const v = this._stabile("valgo", valgo / (this.baseline.valgo + 1e-6));
      if (v !== null) this.minKneeAnkleRatio = Math.min(this.minKneeAnkleRatio, v);
    }
    const v = this._stabile("schiena", schiena - this.baseline.maxLean);
    if (v !== null) this.maxTorsoLeanExcess = Math.max(this.maxTorsoLeanExcess, v);
  }

  _chiudiRep(t) {
    this.state = "IDLE";
    this.piccoRiposo = 0;
    // Movimenti minimi o troppo rapidi non sono ripetizioni
    if (t - this.inizioRep < DURATA_MINIMA || !this._piegato()) {
      if (this.rilettura) return;
      this.feedbackText = "Movimento troppo piccolo: non contato";
      this.feedbackTono = TONI.avviso;
      this.parla("Troppo corto, non lo conto", ["piccolo"]);
      return;
    }
    if (!this._bacinoSceso()) { // piede alzato o passo: si segnala solo sullo schermo, senza interrompere con la voce
      if (this.rilettura) return;
      this.feedbackText = "Piede alzato: non contato";
      this.feedbackTono = TONI.avviso;
      return;
    }
    this.repCount += 1;
    this._valutaRep();
  }

  _piegato() {
    return this.minKneeAngle <= this.baseline.ginocchio - PIEGA_MINIMA;
  }

  _bacinoSceso() {
    // Con le gambe piegate allo stesso modo la distanza anca-caviglia dipende solo dal ginocchio
    const distanza = (gradi) => Math.sin((gradi * Math.PI) / 360);
    return this.maxCalo >= CALO_MINIMO * (1 - distanza(this.minKneeAngle) / distanza(this.baseline.ginocchio));
  }

  /** { sporge, spessore, certa } della schiena in basso; null se non misurata. certa: dritta, o curva per la schiena e non per i vestiti. */
  _dorsoRep() {
    if (this.dorsi.length < 3) return null;
    const [sporge, spessore] = ["sporge", "spessore"].map((k) => median(this.dorsi.map((d) => d[k])));
    const di = spessore - (this.baseline.spessore ?? NaN), cresce = di > SPESSORE_CRESCE[0] && di < SPESSORE_CRESCE[1];
    return { sporge, spessore, certa: sporge <= SOGLIA_SPORGENZA || (cresce && spessore < SPESSORE_MASSIMO) };
  }

  /** Gradi in piu' rispetto allo stare in piedi, tenuti per almeno un terzo della ripetizione; null se non misurati. */
  _colloRep() {
    if (!this.baseline.profilo || this.colli.length < 6) return null;
    const c = [...this.colli].sort((a, b) => a - b);
    return c[Math.floor((c.length * 2) / 3)] - this.baseline.collo;
  }

  /** Metri di cui i talloni sono rimasti su per almeno un terzo del tempo passato in basso; null se non misurati. */
  _talloniRep() {
    if (this.alzate.length < 4) return null;
    return Math.max(0, [...this.alzate].sort((a, b) => a - b)[Math.floor((this.alzate.length * 2) / 3)]);
  }

  /** Il ginocchio piu' in dentro, per almeno un terzo del tempo passato in basso; null se non misurato. */
  _ginocchioInDentro() {
    if (this.baseline.profilo) return null;
    const valori = this.ginocchia.map((v) => (v.length < 4 ? null : [...v].sort((a, b) => a - b)[Math.floor(v.length / 3)]));
    const [sx, dx] = valori;
    if (sx === null && dx === null) return null;
    const lato = dx === null || (sx !== null && sx < dx) ? 0 : 1;
    return { lato: ["sinistro", "destro"][lato], valore: valori[lato] };
  }

  /** Discesa e risalita di questa ripetizione, come vanno nel CSV; quello che non si e' misurato manca. */
  _ritmoRep() {
    // In piedi com'era un attimo prima di scendere; se non si e' visto vale la calibrazione, che puo' leggere le gambe piu' dritte del vero
    const { discesa, risalita, velocita } = tempi(this.traccia, Math.max(this.baseline.ginocchio - 15, ...this.traccia.map((p) => p[1])));
    return {
      ...(discesa === null ? {} : { discesa_s: +discesa.toFixed(2) }),
      ...(risalita === null ? {} : { risalita_s: +risalita.toFixed(2), risalita_gradi_s: Math.round(velocita) }),
    };
  }

  _profondo(hipKnee, ginocchio) {
    const [angolo, altezza] = PROFONDITA[this.profondita][this.profilo ? "profilo" : "fronte"];
    return ginocchio <= angolo || hipKnee <= altezza;
  }

  _valutaRep() {
    const errori = [];
    // Dopo il segnale il giudizio non cambia idea
    if (!this.segnalata && !this._profondo(this.bottomHipKneeDiff, this.minKneeAngle)) errori.push("POCO PROFONDO");
    // Di profilo il piede non e' misurabile in modo affidabile: controllo solo di fronte
    const talloni = this._talloniRep();
    if (!this.profilo && talloni > SOGLIA_TALLONE_M) errori.push("TALLONI SOLLEVATI");
    const dentro = this._ginocchioInDentro();
    if (this.minKneeAnkleRatio < SOGLIA_VALGO || dentro?.valore < SOGLIA_GINOCCHIO) errori.push("GINOCCHIA IN DENTRO");
    if (this.maxTorsoLeanExcess > SOGLIA_SCHIENA_DEG && this.sospetto === null) errori.push("SCHIENA TROPPO INCLINATA");
    const dorso = this._dorsoRep();
    if (dorso?.certa && dorso.sporge > SOGLIA_SPORGENZA) errori.push("SCHIENA CURVA");
    const collo = this._colloRep();
    if (collo > SOGLIA_COLLO_DEG) errori.push("TESTA TROPPO BASSA");

    // "Perfetto" solo se si e' misurato tutto quello che da questo lato si puo' vedere
    const misurato = {
      "POCO PROFONDO": true,
      "SCHIENA TROPPO INCLINATA": !this.spostato && this.sospetto === null,
      "GINOCCHIA IN DENTRO": !this.baseline.profilo && this.ginocchia.every((v) => v.length >= 4) && dentro.valore >= GINOCCHIO_INCERTO, // tutte e due
      "TALLONI SOLLEVATI": !this.profilo && talloni !== null && this.piediVisti >= this.fotogrammi / 2,
      "SCHIENA CURVA": Boolean(dorso?.certa),
      "TESTA TROPPO BASSA": collo !== null,
    };
    const controllati = Object.keys(CONTROLLI).filter((e) => misurato[e] || errori.includes(e)).map((e) => CONTROLLI[e]);
    const vista = this.baseline.profilo ? "profilo" : "fronte";
    const tutto = VISIBILI[vista].every((nome) => controllati.includes(nome));

    const esito = errori.length ? errori.join(" + ") : tutto ? PERFETTO : SENZA_ERRORI;
    const principale = PRIORITA.find((e) => errori.includes(e));
    // La discesa veloce e' un consiglio, non un errore: si dice solo se succede due volte di fila e non c'e' altro da correggere
    const ritmo = this._ritmoRep();
    this.veloci = troppoVeloce(ritmo) ? this.veloci + 1 : 0;
    const piano = !principale && this.veloci >= 2 && this.repCount - this.dettoPiano >= OGNI_PIANO;
    if (piano) this.dettoPiano = this.repCount;
    this.feedbackTono = principale ? TONI.errore : piano ? TONI.avviso : TONI.ok;
    this.feedbackText = `REP ${this.repCount}: ${principale ?? (piano ? "SCENDI PIÙ PIANO" : esito)}`;

    if (principale) this.parla(`${this.repCount}, ${FRASI_ERRORI[principale]}`, [`n${this.repCount}`, CLIP_ERRORI[principale]]);
    else if (piano) this.parla(`${this.repCount}, scendi più piano`, [`n${this.repCount}`, "piano"]);
    else if (tutto) this.parla(`${this.repCount}, perfetto`, [`n${this.repCount}`, `perfetto${1 + (this.repCount % 3)}`]);
    else this.parla(`${this.repCount}`, [`n${this.repCount}`]);

    this.salva({
      timestamp: Math.round(Date.now() / 10) / 100,
      rep: this.repCount,
      min_knee_angle: +this.minKneeAngle.toFixed(1),
      hip_knee_diff_m: +this.bottomHipKneeDiff.toFixed(3),
      min_knee_ratio: +this.minKneeAnkleRatio.toFixed(2),
      torso_excess_deg: +this.maxTorsoLeanExcess.toFixed(1),
      esito,
      vista,
      controllati: controllati.join(" + "),
      telefono_storto_deg: +this.pendenza.toFixed(1),
      ...ritmo,
      ...(talloni === null ? {} : { max_heel_lift_m: +talloni.toFixed(3) }),
      ...(collo === null ? {} : { testa_in_avanti_deg: +collo.toFixed(1) }),
      ...(dorso === null ? {} : { sporgenza_schiena: +dorso.sporge.toFixed(3), spessore_schiena: +dorso.spessore.toFixed(3) }),
      ...(dentro === null ? {} : { ginocchio_punta: +dentro.valore.toFixed(3), ginocchio_lato: dentro.lato }),
    });
  }
}
