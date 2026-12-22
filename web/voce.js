// Voce del coach (sintesi vocale del browser), con segnale acustico di riserva.
const synth = window.speechSynthesis;
const scartate = new Set(); // voci che non sono partite
let attiva = localStorage.getItem("squat_voce") !== "off";
let corrente = null;        // riferimento tenuto vivo: Chrome altrimenti perde la frase
let attesa = 0, guardia = 0;
let audio = null;
let avvisa = () => {};

export const voceAttiva = () => attiva;
export const suAvviso = (fn) => { avvisa = fn; };

function vociItaliane() {
  return (synth?.getVoices() ?? [])
    .filter((v) => /^it([-_]|$)/i.test(v.lang) && !scartate.has(v.voiceURI))
    .sort((a, b) => b.localService - a.localService); // prima quelle che vanno anche offline
}
synth?.getVoices(); // avvia il caricamento dell'elenco

/** Da chiamare dentro un tocco dell'utente: sblocca l'audio su iPhone e Android. */
export function sblocca() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!audio && Ctx) audio = new Ctx();
  audio?.resume();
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

export function parla(testo) {
  if (!attiva) return;
  clearTimeout(attesa);
  clearTimeout(guardia);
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
    if (voce && vociItaliane().length) { attesa = setTimeout(() => parla(testo), 120); return; }
    scartate.clear();
    bip();
    avvisa("La voce non parte. Controlla il volume e che sia installata una voce italiana.");
  };
  u.onstart = () => { clearTimeout(guardia); if (corrente === u) avvisa(""); };
  u.onend = () => { clearTimeout(guardia); };
  u.onerror = (e) => { if (e.error !== "interrupted" && e.error !== "canceled") fallita(); };

  const via = () => {
    synth.resume(); // Chrome puo' restare in pausa dopo un cambio di scheda
    synth.speak(u);
    guardia = setTimeout(fallita, 3000);
  };
  // speak() subito dopo cancel() viene ignorato da Chrome: serve una breve pausa.
  // Se non c'e' nulla da interrompere si parla subito, dentro il gesto dell'utente.
  if (synth.speaking || synth.pending) { synth.cancel(); attesa = setTimeout(via, 120); } else via();
}

export function zitto() {
  clearTimeout(attesa);
  clearTimeout(guardia);
  corrente = null;
  synth?.cancel();
}

export function cambiaVoce() {
  attiva = !attiva;
  localStorage.setItem("squat_voce", attiva ? "on" : "off");
  if (!attiva) zitto();
  return attiva;
}
