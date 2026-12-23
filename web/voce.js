// Voce del coach. Di norma usa clip registrate (Serena o Giovanni), uguali su ogni dispositivo;
// se non si possono usare passa alla sintesi vocale del dispositivo, e come ultima risorsa a un bip.
export const VOCI = ["serena", "giovanni", "dispositivo"];

const leggi = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const scrivi = (k, v) => { try { localStorage.setItem(k, v); } catch { /* memoria non disponibile */ } };

const synth = window.speechSynthesis;
const scartate = new Set(); // voci del dispositivo che non sono partite
let attiva = leggi("squat_voce") !== "off";
let scelta = VOCI.includes(leggi("squat_voce_nome")) ? leggi("squat_voce_nome") : "serena";
let audio = null;
let avvisa = () => {};
let turno = 0; // ogni frase nuova annulla le precedenti ancora in attesa

export const voceAttiva = () => attiva;
export const voceScelta = () => scelta;
export const suAvviso = (fn) => { avvisa = fn; };

/** Da chiamare dentro un tocco dell'utente: sblocca l'audio su iPhone e Android. */
export function sblocca() {
  // iPhone: senza questo l'interruttore silenzioso zittisce anche il coach
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch { /* non supportato */ }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!audio && Ctx) audio = new Ctx();
  if (audio && audio.state !== "running") audio.resume().catch(() => {});
}

// ---------- Clip registrate ----------
const pacchetti = new Map(); // nome -> Promise<Map<clip, { buffer, inizio, lunga }>>
let sorgenti = [];

function carica(nome) {
  if (!pacchetti.has(nome)) {
    const file = async (nomeFile) => {
      const r = await fetch(`voci/${nomeFile}`);
      if (!r.ok) throw new Error(`voci/${nomeFile}: ${r.status}`);
      return r;
    };
    // Tre raccolte per voce: ripetizioni e correzioni, frasi che guidano serie e inquadratura, correzioni aggiunte dopo
    const p = Promise.all([nome, `${nome}-guida`, `${nome}-correzioni`].map(async (base) => {
      const [buffer, indice] = await Promise.all([
        file(`${base}.mp3`).then((r) => r.arrayBuffer()).then((b) => new Promise((ok, no) => audio.decodeAudioData(b, ok, no))),
        file(`${base}.json`).then((r) => r.json()),
      ]);
      return Object.entries(indice).map(([clip, [inizio, lunga]]) => [clip, { buffer, inizio, lunga }]);
    })).then((raccolte) => new Map(raccolte.flat()));
    p.catch(() => pacchetti.delete(nome)); // al prossimo tentativo si riprova
    pacchetti.set(nome, p);
  }
  return pacchetti.get(nome);
}

/** Scarica e prepara la voce scelta, cosi' la prima correzione arriva senza ritardo. */
export function preparaVoce() {
  return audio && scelta !== "dispositivo" ? carica(scelta).catch(() => {}) : Promise.resolve();
}

function fermaClip() {
  for (const s of sorgenti) { try { s.stop(); } catch { /* gia' finita */ } }
  sorgenti = [];
}

const MARGINE = 0.06; // le clip hanno silenzio attorno: assorbe il ritardo dei decoder mp3
async function suona(clip, mio) {
  const raccolta = await carica(scelta);
  if (audio.state !== "running") {
    await Promise.race([audio.resume(), new Promise((r) => setTimeout(r, 500))]);
    if (audio.state !== "running") throw new Error("audio bloccato");
  }
  if (mio !== turno) return;
  let t = audio.currentTime + 0.02;
  for (const nome of clip) {
    if (!raccolta.has(nome)) continue; // es. numeri oltre il 50
    const { buffer, inizio, lunga } = raccolta.get(nome);
    const s = audio.createBufferSource();
    s.buffer = buffer;
    s.connect(audio.destination);
    s.start(t, inizio - MARGINE, lunga + 2 * MARGINE);
    sorgenti.push(s);
    t += lunga + 0.1;
  }
  avvisa("");
}

function bip() {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.frequency.value = 740;
  g.gain.setValueAtTime(0.25, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  o.connect(g).connect(audio.destination);
  o.start(t); o.stop(t + 0.35);
}

// ---------- Sintesi vocale del dispositivo ----------
let corrente = null; // riferimento tenuto vivo: Chrome altrimenti perde la frase
let attesa = 0, guardia = 0;

function vociItaliane() {
  return (synth?.getVoices() ?? [])
    .filter((v) => /^it([-_]|$)/i.test(v.lang) && !scartate.has(v.voiceURI))
    .sort((a, b) => b.localService - a.localService); // prima quelle che vanno anche offline
}
synth?.getVoices(); // avvia il caricamento dell'elenco

function sintetizza(testo) {
  if (!synth) {
    bip();
    avvisa("Questo browser non ha la voce: senti solo un segnale acustico.");
    return;
  }
  const u = new SpeechSynthesisUtterance(testo);
  const voce = vociItaliane()[0];
  u.lang = "it-IT";
  if (voce) u.voice = voce;
  u.rate = 1.05;
  corrente = u;

  const fallita = () => {
    if (corrente !== u) return; // gia' sostituita da una frase nuova
    clearTimeout(guardia);
    corrente = null;
    synth.cancel();
    if (voce) scartate.add(voce.voiceURI);
    if (voce && vociItaliane().length) { attesa = setTimeout(() => sintetizza(testo), 120); return; }
    scartate.clear();
    bip();
    avvisa("La voce del dispositivo non parte. Scegli Serena o Giovanni.");
  };
  u.onstart = () => { clearTimeout(guardia); if (corrente === u) avvisa(""); };
  u.onend = () => clearTimeout(guardia);
  u.onerror = (e) => { if (e.error !== "interrupted" && e.error !== "canceled") fallita(); };

  const via = () => {
    synth.resume(); // Chrome puo' restare in pausa dopo un cambio di scheda
    synth.speak(u);
    guardia = setTimeout(fallita, 3000);
  };
  // speak() subito dopo cancel() viene ignorato da Chrome: serve una breve pausa
  if (synth.speaking || synth.pending) { synth.cancel(); attesa = setTimeout(via, 120); } else via();
}

// ---------- Comandi ----------
/** testo: per la sintesi del dispositivo; clip: nomi delle clip equivalenti. */
export function parla(testo, clip = []) {
  if (!attiva) return;
  const mio = ++turno;
  fermaClip();
  clearTimeout(attesa);
  clearTimeout(guardia);
  if (scelta === "dispositivo" || !audio || !clip.length) { sintetizza(testo); return; }
  if (corrente) { corrente = null; synth?.cancel(); }
  suona(clip, mio).catch((e) => {
    console.warn("Clip non disponibili, uso la voce del dispositivo:", e);
    if (mio === turno) sintetizza(testo);
  });
}

export function zitto() {
  turno++;
  fermaClip();
  clearTimeout(attesa);
  clearTimeout(guardia);
  corrente = null;
  synth?.cancel();
}

export function accendiVoce(si) {
  attiva = si;
  scrivi("squat_voce", si ? "on" : "off");
  if (!si) zitto();
}

export function scegliVoce(nome) {
  zitto();
  scelta = nome;
  scrivi("squat_voce_nome", nome);
}
