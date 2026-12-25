// Riconosce chi si sta allenando dai colori di busto, cosce e stinchi, cioe' dai vestiti: cosi' il conto e' di una persona sola.
// Non guarda il volto, e l'impronta resta in memoria solo durante l'allenamento.
import { gradiDiLato } from "./engine.js";
import { interaInPiedi, riquadro } from "./persona.js";

const OGNI = 0.4, OGNI_DUBBIO = 0.15; // secondi tra due letture: di piu' quando bisogna decidere
const DIVERSO = 14;        // distanza tra colori. Nei video di prova: stessa persona al massimo 10, persone diverse almeno 17
const SOMIGLIA = 16;       // piu' largo quando si cerca qualcuno: puo' essere accovacciato, e in ombra
const LUCE = 10;           // sfondo cambiato: e' cambiata la luce o la posizione del telefono, non per forza la persona
const RICORDA = 7;         // letture da cui si ricava l'impronta di ogni vista
const SENZA_POSA = 0.5;    // secondi senza posa dopo i quali puo' essere arrivato un altro
const SALTO = 0.35, SCALA = 1.3; // in un decimo di secondo un corpo non si sposta e non cambia grandezza cosi' tanto
const SPOSTATO = 0.3;      // piedi tornati in un altro punto: serve una nuova calibrazione. In lunghezze del busto, come SALTO
const FERMO = 0.1, ASSESTATO = 1.3; // piedi nello stesso punto tra due letture, e per quanti secondi: prima non si sa dove si mettera'
const ATTESA_NUOVA = 2, LETTURE_NUOVA = 4; // secondi da fermo e letture prima di accettare un'altra persona
const OGNI_RICERCA = 0.7, OGNI_RITORNO = 1.5; // secondi tra due ricerche con il rilevatore
const LATO = 480;          // pixel dell'immagine rimpicciolita su cui si leggono i colori
const ZONE = { busto: [[11, 23], [12, 24]], coscia: [[23, 25], [24, 26]], stinco: [[25, 27], [26, 28]] };

const mediano = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
const mediana = (colori) => [0, 1, 2].map((i) => mediano(colori.map((c) => c[i])));
/** La luminosita' pesa meta': cambia con le ombre piu' del colore. */
const lontani = (a, b) => Math.hypot((a[0] - b[0]) / 2, a[1] - b[1], a[2] - b[2]);

/** Da RGB a Lab: qui la distanza tra due colori somiglia a quella che vede l'occhio. */
function lab(...rgb) {
  const [r, g, b] = rgb.map((v) => (v > 10.3 ? ((v / 255 + 0.055) / 1.055) ** 2.4 : v / 3295));
  const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, 0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089].map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

let tela = null;
/** Colori di chi e' nell'immagine: { busto, coscia, stinco, sfondo }, o null se una zona non si vede. */
export function leggiColori(immagine, w, h, lm) {
  const k = Math.min(1, LATO / Math.max(w, h)), l = Math.round(w * k), a = Math.round(h * k);
  tela ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (tela.canvas.width !== l || tela.canvas.height !== a) Object.assign(tela.canvas, { width: l, height: a });
  tela.drawImage(immagine, 0, 0, l, a);
  return coloriDa(tela.getImageData(0, 0, l, a).data, l, a, lm);
}

export function coloriDa(dati, w, h, lm) {
  const pixel = (x, y) => {
    const i = 4 * (Math.floor(y * h) * w + Math.floor(x * w));
    return lab(dati[i], dati[i + 1], dati[i + 2]);
  };
  const dentro = (x, y) => x >= 0 && y >= 0 && x < 1 && y < 1;
  const esito = {};
  for (const [nome, tratti] of Object.entries(ZONE)) {
    const visti = [];
    for (const [p, q] of tratti) {
      for (let s = 0.2; s < 0.81; s += 0.05) {
        const x = lm[p].x + s * (lm[q].x - lm[p].x), y = lm[p].y + s * (lm[q].y - lm[p].y);
        if (dentro(x, y)) visti.push(pixel(x, y));
      }
    }
    if (visti.length < 13) return null;
    esito[nome] = mediana(visti);
  }
  // Lo sfondo in punti fissi, tranne dove c'e' la persona
  const { x: da, w: largo } = riquadro(lm);
  esito.sfondo = [];
  for (let x = 0.03; x < 1; x += 0.047) {
    for (let y = 0.05; y < 1; y += 0.1) esito.sfondo.push(x > da - 0.1 && x < da + largo + 0.1 ? null : pixel(x, y));
  }
  return esito;
}

/** Vero se gran parte dello sfondo ha cambiato colore. Chi ci passa davanti ne copre solo un pezzo. */
function luceCambiata(a, b) {
  const d = a.flatMap((c, i) => (c && b[i] ? [lontani(c, b[i])] : []));
  return d.length >= 20 && mediano(d) > LUCE;
}

/** "profilo", "fronte" o null a tre quarti: di lato il braccio copre la maglia, quindi le due viste non si confrontano. */
function vistaDi(lm3d) {
  const gradi = gradiDiLato(lm3d.map(({ x, y, z }) => [x, y, z]));
  return gradi > 55 ? "profilo" : gradi < 40 ? "fronte" : null;
}

/** Vero se almeno una gamba e' tesa: accovacciati le ombre cambiano i colori. */
function dritto(lm, lm3d) {
  const meno = (a, b) => [lm3d[a].x - lm3d[b].x, lm3d[a].y - lm3d[b].y, lm3d[a].z - lm3d[b].z];
  return interaInPiedi(lm) && [[23, 25, 27], [24, 26, 28]].some(([a, g, c]) => {
    const u = meno(a, g), v = meno(c, g);
    return (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v)) < -0.866; // oltre 150 gradi
  });
}

/** Dove sta il corpo e quanto e' grande, in altezze dell'immagine. */
function corpo(lm, aspect) {
  const medio = (a, b) => [((lm[a].x + lm[b].x) / 2) * aspect, (lm[a].y + lm[b].y) / 2];
  const spalle = medio(11, 12), anche = medio(23, 24);
  return { centro: medio(11, 24), piede: medio(27, 28), busto: Math.hypot(spalle[0] - anche[0], spalle[1] - anche[1]) + 1e-6 };
}
const tra = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** Quanto una lettura dista dall'impronta. Se quella vista non e' ancora nota si confrontano solo le gambe. */
function confronta(impronta, colori, vista) {
  const stessa = impronta[vista], note = stessa ?? Object.values(impronta)[0];
  const d = (zona) => lontani(mediana(note.map((c) => c[zona])), colori[zona]);
  const gambe = Math.min(d("coscia"), d("stinco"));
  return {
    gambe, // cambiate entrambe le zone
    distanza: stessa ? Math.max(d("busto"), d("coscia"), d("stinco")) : gambe,
    luce: luceCambiata(note.at(-1).sfondo, colori.sfondo),
  };
}

export class Identita {
  constructor() { this.azzera(); }

  /** Nuovo allenamento: il primo che si mette in posizione e' quello che si allena. */
  azzera() {
    this.impronta = null;  // { fronte: [colori], profilo: [colori] } di chi si allena
    this.prima = null;     // chi c'era prima, finche' il nuovo non fa uno squat: { impronta, ...dati dell'app }
    this.altro = null;     // si sta seguendo qualcun altro: { da, letture, piede, ritrovato }
    this.continua = false; // mai perso di vista dall'ultima volta in cui era lui
    this.posto = null;     // dove stava in piedi l'ultima volta
    this.scorso = null;    // dov'era all'ultima lettura in cui era lui
    this.fermoDa = 0;      // da quando sta in piedi nello stesso punto
    this.rientrato = false; // perso di vista e ritrovato: resta da vedere se si e' messo in un altro punto
    this.ultimo = null; this.vistoL = -Infinity;
    this.interrotto = false; // in questo fotogramma si e' cominciato a seguire un corpo forse diverso
    this.prossima = 0; this.ricerca = 0;
  }

  /** Vero se nell'immagine si sta seguendo qualcun altro: niente disegno sopra di lui. */
  get estraneo() { return Boolean(this.altro) && !this.altro.ritrovato; }

  /** Da chiamare a ogni fotogramma con una posa credibile. leggi() restituisce i colori. Eventi, o null:
   *  "nuova" un'altra persona ha preso il posto; "torna" e' tornato chi c'era prima; "spostato" e' lui, fermo in piedi da ASSESTATO secondi in un altro punto. */
  aggiorna(t, lm, lm3d, aspect, leggi) {
    const c = corpo(lm, aspect);
    this.interrotto = this._saltato(c, t - this.vistoL);
    this.vistoL = t;
    this.ultimo = c;
    if (this.interrotto) {
      this._perdi(t);
      if (this.altro) Object.assign(this.altro, { da: t, letture: [], piede: c.piede });
    }
    // Chi passa e basta non prende il posto di nessuno: conta solo chi si ferma
    if (this.altro && tra(c.piede, this.altro.piede) > SPOSTATO * c.busto) Object.assign(this.altro, { da: t, letture: [], piede: c.piede });
    if (t >= this.prossima && dritto(lm, lm3d)) {
      const vista = vistaDi(lm3d), colori = vista && leggi();
      if (colori) {
        const deciso = this._giudica(t, colori, vista, c);
        this.prossima = t + (this.altro || this.rientrato ? OGNI_DUBBIO : OGNI);
        if (deciso) return deciso;
      }
    }
    const a = this.altro;
    return a && t - a.da >= ATTESA_NUOVA && a.letture.length >= LETTURE_NUOVA ? "nuova" : null;
  }

  _saltato(c, passato) {
    if (!this.ultimo) return false;
    if (passato > SENZA_POSA) return true;
    const scala = c.busto / this.ultimo.busto;
    return tra(c.centro, this.ultimo.centro) > SALTO * this.ultimo.busto * Math.max(1, passato / 0.1) || scala > SCALA || scala < 1 / SCALA;
  }

  _perdi(t) {
    this.continua = false;
    this.rientrato = true;
    this.scorso = null;
    this.prossima = t;
  }

  _giudica(t, colori, vista, c) {
    if (!this.impronta) {
      this.impronta = { [vista]: [colori] };
      this._eLui(c);
      return null;
    }
    const { distanza, gambe, luce } = confronta(this.impronta, colori, vista);
    // Finche' non lo si perde di vista e' sempre lui, anche se si toglie la felpa: si cerca solo chi gli e' passato sopra
    if (luce || (this.continua ? gambe : distanza) <= DIVERSO) {
      if (luce) this.impronta = {}; // i colori di prima non valgono piu'
      this.impronta[vista] = [...(this.impronta[vista] ?? []), colori].slice(-RICORDA);
      this.altro = null;
      this.continua = true;
      // Tra due letture lontane nel tempo puo' esserci stato uno squat
      const fermo = this.scorso && t - this.scorso.t < 0.6 && tra(c.piede, this.scorso.piede) < FERMO * c.busto;
      this.scorso = { ...c, t };
      if (!fermo) this.fermoDa = t;
      if (!fermo || (this.rientrato && t - this.fermoDa < ASSESTATO)) return null;
      const spostato = this.rientrato && (tra(c.piede, this.posto.piede) > SPOSTATO * c.busto || Math.abs(c.busto / this.posto.busto - 1) > 0.12);
      this.rientrato = false;
      this.posto = c;
      return spostato ? "spostato" : null;
    }
    if (this.prima && confronta(this.prima.impronta, colori, vista).distanza <= DIVERSO) return "torna";
    if (!this.altro || this.altro.ritrovato) this.altro = { da: t, letture: [], piede: c.piede, ritrovato: false };
    this.altro.letture.push([vista, colori]);
    return null;
  }

  _eLui(c) {
    this.altro = null;
    this.continua = true;
    this.rientrato = false;
    this.posto = c;
    this.scorso = null;
  }

  /** Dopo "nuova": da adesso si allena lui. dati: cosa ricordare di chi c'era, null se non aveva fatto niente. */
  accogli(dati) {
    if (dati) this.prima = { ...dati, impronta: this.impronta };
    this.impronta = {};
    for (const [vista, colori] of this.altro.letture) (this.impronta[vista] ??= []).push(colori);
    for (const v of Object.keys(this.impronta)) this.impronta[v] = this.impronta[v].slice(-RICORDA);
    this._eLui(this.ultimo);
  }

  /** Dopo "torna": restituisce i dati lasciati ad accogli(). */
  riprendi() {
    const { impronta, ...dati } = this.prima;
    this.impronta = impronta;
    this.prima = null;
    this._eLui(this.ultimo);
    return dati;
  }

  /** Vero se conviene cercare nell'immagine la persona giusta: mentre se ne segue un'altra, o se puo' tornare chi c'era prima. */
  daCercare(t) {
    if (!(this.estraneo || (this.prima && !this.altro)) || t < this.ricerca) return false;
    this.ricerca = t + (this.altro ? OGNI_RICERCA : OGNI_RITORNO);
    return true;
  }

  /** Vero se questi colori sono di chi si cerca. In qualsiasi posizione, quindi con piu' margine. */
  somiglia(colori, lm3d) {
    const vista = vistaDi(lm3d);
    return Boolean(colori && vista) && [this.altro && this.impronta, this.prima?.impronta]
      .some((i) => i && confronta(i, colori, vista).distanza <= SOMIGLIA);
  }

  /** La ricerca l'ha trovato: si riprende a seguire lui, e la prossima volta che sta in piedi si conferma. */
  ritrovato(t) {
    this.altro = { da: t, letture: [], piede: [Infinity, Infinity], ritrovato: true };
    this.ultimo = null;
    this._perdi(t);
  }
}
