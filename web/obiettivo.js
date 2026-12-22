// Obiettivo dell'allenamento: serie, ripetizioni, recupero e profondita', ricordati nel browser.
// Percorso segue l'allenamento; e' logica pura, senza dipendenze dalla pagina.
const CHIAVE = "squat_obiettivo";
export const LIMITI = { serie: [1, 10, 1], reps: [3, 50, 1], recupero: [15, 300, 15] }; // minimo, massimo, passo
const BASE = { libero: false, serie: 3, reps: 12, recupero: 60, profondita: "mezzo" };

export function leggiObiettivo() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(CHIAVE)) ?? {}; } catch { /* illeggibile: valori di base */ }
  const o = { ...BASE };
  for (const [k, [min, max]] of Object.entries(LIMITI)) if (s[k] >= min && s[k] <= max) o[k] = s[k];
  o.libero = s.libero === true;
  if (s.profondita === "parallelo") o.profondita = s.profondita;
  return o;
}
export function salvaObiettivo(o) {
  try { localStorage.setItem(CHIAVE, JSON.stringify(o)); } catch { /* memoria non disponibile */ }
}

/** 45 -> "45 s", 60 -> "1 min", 90 -> "1:30 min" */
export const durata = (s) => (s < 60 ? `${s} s` : s % 60 ? `${orologio(s)} min` : `${s / 60} min`);
export const orologio = (s) => (s < 60 ? `${s}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);

const DIECI = 10;
export class Percorso {
  constructor(obiettivo) {
    this.obiettivo = obiettivo;
    this.serie = 1;
    this.fineRecupero = null; // istante in secondi; null = si sta lavorando
    this.dettoDieci = false;
  }
  get inRecupero() { return this.fineRecupero !== null; }

  /** Dopo la ripetizione n della serie: "tre" (ne mancano tre), "serie" (serie finita), "fine" o null. */
  dopoRep(n) {
    const { libero, reps, serie } = this.obiettivo;
    if (libero) return null;
    if (n >= reps) return this.serie >= serie ? "fine" : "serie";
    return reps - n === 3 ? "tre" : null;
  }

  iniziaRecupero(t) {
    this.fineRecupero = t + this.obiettivo.recupero;
    this.dettoDieci = this.obiettivo.recupero <= DIECI + 5; // recupero troppo corto per avvisare
  }
  /** Secondi interi che mancano. */
  restano(t) { return Math.max(0, Math.ceil(this.fineRecupero - t)); }

  /** Da chiamare di continuo nel recupero: "dieci", "riparti" o null. */
  controllaRecupero(t) {
    const s = this.restano(t);
    if (s <= 0) return "riparti";
    if (s > DIECI || this.dettoDieci) return null;
    this.dettoDieci = true;
    return "dieci";
  }
  riparti() {
    this.serie++;
    this.fineRecupero = null;
  }
}
