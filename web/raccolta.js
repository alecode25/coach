// Raccolta dati, nascosta: si apre aggiungendo ?raccolta all'indirizzo. Si sceglie il tipo di serie, la si esegue e si scarica un file
// con i soli punti del corpo che usa il motore, niente video. strumenti/prova_limiti.mjs rilegge i file e dice quali limiti reggono.
import { INDICI, SquatEngine } from "./engine.js";

/** Le serie da registrare per ogni persona. errore: quello che l'app dovrebbe trovare, null se gli squat sono buoni. */
export const TIPI = {
  "buoni-fronte": { nome: "Buoni, di fronte", vista: "fronte", quanti: 10, errore: null },
  "buoni-lato": { nome: "Buoni, di lato", vista: "profilo", quanti: 10, errore: null },
  "poco-profondi": { nome: "Poco profondi, di fronte", vista: "fronte", quanti: 5, errore: "POCO PROFONDO" },
  ginocchia: { nome: "Ginocchia in dentro, di fronte", vista: "fronte", quanti: 5, errore: "GINOCCHIA IN DENTRO" },
  talloni: { nome: "Talloni alzati, di fronte", vista: "fronte", quanti: 5, errore: "TALLONI SOLLEVATI" },
  "schiena-inclinata": { nome: "Schiena troppo inclinata, di lato", vista: "profilo", quanti: 5, errore: "SCHIENA TROPPO INCLINATA" },
  "schiena-curva": { nome: "Schiena curva, di lato", vista: "profilo", quanti: 5, errore: "SCHIENA CURVA" },
  "testa-bassa": { nome: "Testa bassa, di lato", vista: "profilo", quanti: 5, errore: "TESTA TROPPO BASSA" },
};
export const PERSONE = [..."ABCDEFGH"]; // una lettera e non un nome

const tondo = (cifre) => (v) => +v.toFixed(cifre);
const r2 = tondo(2), r3 = tondo(3), r4 = tondo(4), r5 = tondo(5);

/** Tutto quello che riceve il motore, nello stesso ordine: cosi' la serie si puo' rifare identica con altri limiti. */
export class Registro {
  /** chi: { persona, altezza (cm o null), tipo, profondita } */
  constructor(chi) {
    Object.assign(this, chi);
    this.passi = [];    // fotogrammi [t, immagine, spazio, dorso] e, in mezzo, ["aspetto", valore] e ["riparti", ripetizioni]
    this.pendenze = []; // [passo, gradi o null]: risposte della stanza alla domanda "quanto e' storto il telefono?"
    this.inizio = null;
    this.aspetto = null;
  }
  fotogramma(t, lm3d, lm2d, aspetto, dorso) {
    this.inizio ??= t;
    if (aspetto !== this.aspetto) this.passi.push(["aspetto", this.aspetto = aspetto]);
    this.passi.push([r3(t - this.inizio), INDICI.map((i) => [r5(lm2d[i].x), r5(lm2d[i].y), r2(lm2d[i].visibility ?? 0)]).flat(),
      INDICI.map((i) => [r4(lm3d[i].x), r4(lm3d[i].y), r4(lm3d[i].z)]).flat(), dorso ? [r4(dorso.sporge), r4(dorso.spessore)] : 0]);
  }
  riparti(ripetizioni) { this.passi.push(["riparti", ripetizioni]); }
  pendenza(gradi) {
    this.pendenze.push([this.passi.length, gradi === null ? null : r2(gradi)]);
    return gradi;
  }

  /** Il contenuto del file. contati: dall'app; fatti: detti da chi registra. */
  file(contati, fatti, data = new Date()) {
    const { persona, altezza, tipo, profondita, passi, pendenze } = this;
    return { formato: 1, data: data.toLocaleDateString("sv-SE"), persona, altezza_cm: altezza, tipo, profondita, contati, fatti, punti: INDICI, pendenze, passi };
  }
}

/** Rifa' una serie registrata: { righe, misure }. prendi(i): quali fotogrammi usare, per vedere quanto cambiano le misure con altri. */
export function rileggi({ passi, pendenze, punti, profondita }, { prendi = () => true, ...opzioni } = {}) {
  const righe = [], misure = [];
  let ora = 0, aspetto = 1, n = 0;
  const motore = new SquatEngine({ profondita, ...opzioni, salva: (r, m) => { righe.push(r); misure.push(m); },
    verticale: () => pendenze.findLast(([passo]) => passo <= ora + 1)?.[1] ?? null });
  passi.forEach(([t, immagine, spazio, dorso], i) => {
    ora = i;
    if (t === "aspetto") { aspetto = immagine; return; }
    if (t === "riparti") { motore.nuovaSerie(); motore.repCount = immagine; return; }
    if (!prendi(n++)) return;
    const lm2d = [], lm3d = [];
    punti.forEach((p, k) => {
      const [x, y, visibility] = immagine.slice(3 * k), [a, b, c] = spazio.slice(3 * k);
      lm2d[p] = { x, y, visibility };
      lm3d[p] = { x: a, y: b, z: c };
    });
    motore.update(t, lm3d, lm2d, aspetto, dorso ? { sporge: dorso[0], spessore: dorso[1] } : null);
  });
  return { righe, misure };
}

/** Aggiunge alla pagina la scelta della serie. avvia(registro) la fa partire. */
export function monta(avvia, profondita) {
  const scheda = document.createElement("section");
  scheda.className = "scheda raccolta";
  scheda.innerHTML = `<h2>Raccolta dati</h2>
    <p class="nota">Salva solo i punti del corpo, niente video. Per le serie con errori niente pesi.</p>
    <label>Persona<select name="persona"></select></label>
    <label>Altezza in cm<input name="altezza" type="number" inputmode="numeric" min="100" max="230" placeholder="facoltativa"></label>
    <label>Serie<select name="tipo"></select></label>
    <button type="button" class="primario">Registra</button>`;
  const [persona, altezza, tipo] = ["persona", "altezza", "tipo"].map((n) => scheda.querySelector(`[name="${n}"]`));
  persona.append(...PERSONE.map((p) => new Option(p, p)));
  tipo.append(...Object.entries(TIPI).map(([k, { nome, quanti }]) => new Option(`${nome} (${quanti})`, k)));
  scheda.querySelector("button").onclick = () => {
    const cm = altezza.valueAsNumber;
    avvia(new Registro({ persona: persona.value, altezza: cm >= 100 && cm <= 230 ? cm : null, tipo: tipo.value, profondita: profondita() }));
  };
  document.querySelector("#v-allenati h1").after(scheda);
}
