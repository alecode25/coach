import { SquatEngine } from "./engine.js";
import { parla, zitto, sblocca, preparaVoce, accendiVoce, voceAttiva, scegliVoce, voceScelta, suAvviso } from "./voce.js";
import { attivaVetro } from "./vetro.js";
import { Guardiano, Annunci } from "./persona.js";
import { LIMITI, Percorso, leggiObiettivo, salvaObiettivo, durata, orologio } from "./obiettivo.js";
import { Schiena } from "./schiena.js";
import { caricaPosa, caricaOggetti, anticipa, suProgresso, istante, nero } from "./modelli.js";

const $ = (id) => document.getElementById(id);
const video = $("video"), canvas = $("canvas"), ctx = canvas.getContext("2d");

function mostraTesto(el, testo) {
  el.textContent = testo;
  el.hidden = !testo;
}
suAvviso((testo) => { mostraTesto($("avvisoCasa"), testo); mostraTesto($("avvisoVoce"), testo); });

// ---------- Storico (salvato nel browser, scaricabile in CSV) ----------
const CHIAVE = "squat_log";
let log = [];
try { log = JSON.parse(localStorage.getItem(CHIAVE)) || []; } catch { /* dati illeggibili: si riparte */ }
let fatte = []; // ripetizioni dell'allenamento in corso
const pulita = (r) => r.esito === "SQUAT PERFETTO";

function salva(rep) {
  const riga = { ...rep, serie: percorso.serie };
  log.push(riga);
  fatte.push(riga);
  try { localStorage.setItem(CHIAVE, JSON.stringify(log)); } catch { /* memoria piena */ }
}

const el = (nome, testo = "", classe = "") => {
  const e = document.createElement(nome);
  e.textContent = testo;
  if (classe) e.className = classe;
  return e;
};
const giornoDi = (data) => data.toLocaleDateString("sv-SE"); // AAAA-MM-GG, ora locale
const percento = (reps) => `${Math.round((100 * reps.filter(pulita).length) / reps.length)}%`;
const maiuscola = (t) => t[0].toUpperCase() + t.slice(1);

/** Errori ordinati dal piu' frequente: [["Poco profondo", 3], ...] */
function contaErrori(reps) {
  const n = {};
  for (const r of reps) {
    if (!pulita(r)) for (const e of r.esito.split(" + ")) n[e] = (n[e] || 0) + 1;
  }
  return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([e, q]) => [maiuscola(e.toLowerCase()), q]);
}

function disegnaCasa() {
  const giorni = new Map();
  for (const r of log) {
    const g = giornoDi(new Date(r.timestamp * 1000));
    if (!giorni.has(g)) giorni.set(g, []);
    giorni.get(g).push(r);
  }

  // Oggi e ultimi 7 giorni
  const oggi = giorni.get(giornoDi(new Date())) ?? [];
  $("oggiN").textContent = oggi.length;
  $("oggiP").hidden = !oggi.length;
  if (oggi.length) $("oggiPerc").textContent = percento(oggi);
  const ultimi = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return { d, n: giorni.get(giornoDi(d))?.length ?? 0 };
  });
  const massimo = Math.max(1, ...ultimi.map((x) => x.n));
  $("settimana").replaceChildren(...ultimi.map(({ d, n }, i) => {
    const c = el("div", "", `${n ? "" : "zero"} ${i === 6 ? "oggi" : ""}`.trim()), barra = el("i");
    barra.style.setProperty("--v", n / massimo);
    c.append(el("span", n || ""), barra, el("span", d.toLocaleDateString("it-IT", { weekday: "short" })));
    return c;
  }));
  $("settimana").setAttribute("aria-label", "Squat degli ultimi 7 giorni: " +
    ultimi.map(({ d, n }) => `${d.toLocaleDateString("it-IT", { weekday: "long" })} ${n}`).join(", "));

  // Progressi
  $("vuoto").hidden = log.length > 0;
  $("dati").hidden = !log.length;
  if (!log.length) return;
  $("totN").textContent = log.length;
  $("totP").textContent = percento(log);
  $("totG").textContent = giorni.size;
  const errori = contaErrori(log);
  $("sezErrori").hidden = !errori.length;
  $("errori").replaceChildren(...errori.map(([nome, n]) => {
    const li = el("li"), barra = el("i");
    barra.style.setProperty("--v", n / errori[0][1]);
    li.append(el("span", nome), el("span", n), barra);
    return li;
  }));
  $("giorni").replaceChildren(...[...giorni].reverse().slice(0, 14).map(([g, reps]) => {
    const li = el("li"), data = new Date(`${g}T12:00`);
    li.append(el("strong", maiuscola(data.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }))),
      el("small", `${percento(reps)} perfetti`), el("b", reps.length));
    return li;
  }));
}

function scaricaCsv() {
  const colonne = ["timestamp", "rep", "min_knee_angle", "hip_knee_diff_m", "max_heel_lift_m",
    "min_knee_ratio", "torso_excess_deg", "esito", "serie", "curvatura_schiena_deg"];
  const righe = [colonne.join(","), ...log.map((r) => colonne.map((c) => JSON.stringify(r[c] ?? "")).join(","))];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([righe.join("\n")], { type: "text/csv" }));
  a.download = "log_allenamento.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Scheletro ----------
const PUNTI = [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const LINEE = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32]];
/** schiena: i 4 punti della curva in pixel, solo di profilo; prende il posto delle linee dritte del busto. */
function disegna(lm, schiena = null) {
  const w = canvas.width, h = canvas.height, s = Math.max(w, h) / 1280;
  ctx.clearRect(0, 0, w, h);
  if (!lm) return;
  const ok = (i) => (lm[i].visibility ?? 0) > 0.5;
  ctx.strokeStyle = "rgb(255 255 255 / .85)"; ctx.lineWidth = 4 * s; ctx.lineCap = "round";
  for (const [a, b] of LINEE) {
    if (schiena && b - a === 12 && a < 13) continue;
    if (ok(a) && ok(b)) {
      ctx.beginPath(); ctx.moveTo(lm[a].x * w, lm[a].y * h); ctx.lineTo(lm[b].x * w, lm[b].y * h); ctx.stroke();
    }
  }
  if (schiena) {
    const [a, b, c, d] = schiena, meta = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    ctx.strokeStyle = "#3ddbe4"; ctx.lineWidth = 7 * s; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(...a); ctx.quadraticCurveTo(...b, ...meta(b, c)); ctx.quadraticCurveTo(...c, ...d); ctx.stroke();
  }
  ctx.fillStyle = "#3ddbe4";
  for (const i of PUNTI) {
    if (ok(i)) { ctx.beginPath(); ctx.arc(lm[i].x * w, lm[i].y * h, 6.5 * s, 0, 7); ctx.fill(); }
  }
}

// ---------- Avvio e fine ----------
let pose = null, oggetti = null, motore = null, percorso = null, attivo = false, blocco = null;
let evento = null; // cosa succede dopo la ripetizione appena contata
let completo = false; // ultima ripetizione dell'ultima serie fatta
const guardiano = new Guardiano(), annunci = new Annunci();
const schiena = new Schiena((gradi) => motore?.curvaSchiena(gradi));

function spiega(e) {
  if (!navigator.mediaDevices) return "La fotocamera funziona solo da un indirizzo https.";
  if (e.name === "NotAllowedError") return "Permesso negato. Consenti la fotocamera nelle impostazioni del browser e riprova.";
  if (e.name === "NotFoundError") return "Nessuna fotocamera trovata su questo dispositivo.";
  if (e.name === "NotReadableError") return "La fotocamera è usata da un'altra app. Chiudila e riprova.";
  return "Caricamento non riuscito. Controlla la connessione e riprova.";
}

async function tieniAcceso() {
  try { blocco = await navigator.wakeLock?.request("screen"); } catch { /* non disponibile */ }
}
function spegniCamera() {
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}

async function avvia() {
  const btn = $("btnAvvia");
  btn.disabled = true;
  btn.textContent = "Un attimo…";
  $("errore").hidden = true;
  // Prima di ogni attesa: su iPhone la voce si sblocca solo dentro il tocco
  sblocca();
  parla("Mettiti in posizione", ["posizione"]);
  preparaVoce();
  const modello = caricaPosa(); // insieme alla fotocamera, non dopo
  modello.catch(() => {}); // gestito piu' sotto
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
    });
    await video.play();
  } catch (e) {
    console.error(e);
    spegniCamera();
    mostraTesto($("errore"), spiega(e));
    return;
  } finally {
    btn.disabled = false;
    btn.textContent = "Inizia allenamento";
  }
  fatte = [];
  percorso = new Percorso({ ...obiettivo });
  evento = null;
  completo = false;
  nascondiEsito();
  motore = new SquatEngine({ parla: parlaMotore, salva, profondita: obiettivo.profondita });
  annunci.azzera(performance.now() / 1000);
  $("recupero").hidden = true;
  guardiano.azzera();
  schiena.nuovoAllenamento();
  sospesi.length = 0;
  ultimo = { testo: "", tono: "lavoro" };
  ultimoVideoT = -1;
  disegna(null);
  stato("", "lavoro");
  mostraAvviso(null);
  $("numero").textContent = 0;
  $("casa").hidden = true;
  $("allenamento").hidden = false;
  adatta();
  attivo = true;
  tieniAcceso();
  // Ci si puo' gia' inquadrare mentre il modello finisce di arrivare
  const mio = motore;
  try {
    if (!pose) suProgresso((p) => { if (attivo && motore === mio) stato(p < 100 ? `Preparo il coach ${p}%` : "Preparo il coach", "calibra"); });
    pose = await modello;
  } catch (e) {
    console.error(e);
    if (!attivo || motore !== mio) return;
    termina();
    mostraTesto($("errore"), spiega(e));
    return;
  } finally {
    suProgresso(() => {});
  }
  if (!attivo || motore !== mio) return; // terminato nell'attesa
  if (!oggetti) {
    caricaOggetti().then((o) => { oggetti = o; }, (e) => { console.error(e); oggetti = "assente"; });
  }
  requestAnimationFrame(ciclo);
}

/** completato: obiettivo raggiunto, la voce sta gia' facendo i complimenti. */
function termina(completato = false) {
  attivo = false;
  nascondiEsito();
  if (!completato) zitto();
  spegniCamera();
  blocco?.release();
  blocco = null;
  $("allenamento").hidden = true;
  $("casa").hidden = false;
  disegnaCasa();
  if (!fatte.length) return;
  if (!completato) parla("Ottimo lavoro!", ["fine"]);

  const { libero, serie } = percorso.obiettivo, finite = completato || percorso.inRecupero ? percorso.serie : percorso.serie - 1;
  $("rTitolo").textContent = `${fatte.length} squat`;
  $("rTesto").textContent = (libero ? "" : completato ? "Obiettivo raggiunto. " : `Serie complete: ${finite} di ${serie}. `) +
    (fatte.every(pulita) ? "Tutti perfetti." : `${percento(fatte)} perfetti.`);
  $("rErrori").replaceChildren(...contaErrori(fatte).map(([nome, n]) => {
    const li = el("li");
    li.append(el("span", nome), el("b", n));
    return li;
  }));
  $("riepilogo").showModal();
}

/** Video a tutto schermo; intero solo se riempire lo schermo taglierebbe via troppa immagine. */
function adatta() {
  if (!video.videoWidth) return;
  const a = video.videoWidth / video.videoHeight, b = innerWidth / innerHeight;
  $("allenamento").classList.toggle("intera", Math.min(a / b, b / a) < 0.6);
}
addEventListener("resize", adatta);

function stato(testo, tono) {
  if ($("stato").textContent !== testo) $("stato").textContent = testo;
  $("stato").dataset.tono = tono;
}

const AVVISI = {
  piedi: "Posizionati in modo che si vedano i piedi",
  persona: "Non ti vedo bene. Mettiti in piedi, con i piedi visibili",
};
const FRASI_AVVISI = {
  piedi: ["Fammi vedere anche i piedi", ["piedi"]],
  persona: ["Non ti vedo bene, mettiti davanti al telefono", ["nonvedo"]],
};
/** Riquadro al centro; la fotocamera continua a cercare e lo toglie da sola. */
function mostraAvviso(tipo) {
  const a = $("avviso");
  a.hidden = !tipo;
  if (!tipo || a.dataset.tipo === tipo) return;
  a.dataset.tipo = tipo;
  a.querySelector("span").textContent = AVVISI[tipo];
  a.querySelector("use").setAttribute("href", `#i-${tipo}`);
}

/** Chiede al rilevatore se la posa e' una persona; se sta seguendo altro, sposta la ricerca. */
function verifica(t, lm) {
  const w = video.videoWidth, h = video.videoHeight;
  const trovati = oggetti.detectForVideo(video, istante()).detections.map(({ boundingBox: b, categories: [c] }) =>
    ({ nome: c.categoryName, punteggio: c.score, x: b.originX / w, y: b.originY / h, w: b.width / w, h: b.height / h }));
  if (!guardiano.controlla(t, lm, trovati)) return true;
  // Un fotogramma nero fa dimenticare la posa sbagliata, il secondo mostra solo la persona, se c'e'
  const tela = nero(w, h);
  pose.detectForVideo(tela, istante());
  const p = trovati.filter((o) => o.nome === "person").sort((a, b) => b.punteggio - a.punteggio)[0];
  if (p) {
    const x = Math.max(0, p.x - 0.03) * w, y = Math.max(0, p.y - 0.03) * h;
    const l = Math.min(w - x, (p.w + 0.06) * w), a = Math.min(h - y, (p.h + 0.06) * h);
    tela.getContext("2d").drawImage(video, x, y, l, a, x, y, l, a);
    pose.detectForVideo(tela, istante());
  }
  return false;
}

// ---------- Serie e recupero ----------
const FRASI_PERCORSO = {
  tre: ["Dai, ne mancano tre", "tre"],
  serie: ["Serie finita, adesso recupera", "recupera"],
  fine: ["Allenamento finito, ottimo lavoro!", "completo"],
};
// ---------- Esito della ripetizione ----------
const SUGGERIMENTI = { profondo: "Scendi di più", talloni: "Talloni a terra", ginocchia: "Ginocchia in fuori", schiena: "Schiena più dritta" };
const DURATA_BENE = 1.1, DURATA_MALE = 1.7; // secondi: l'errore resta di piu' perche' c'e' da leggere
let esitoFino = 0, esitoTimer = 0;

/** Spunta verde, oppure X rossa con cosa correggere (consiglio). */
function mostraEsito(consiglio) {
  const e = $("esito"), dura = consiglio ? DURATA_MALE : DURATA_BENE;
  nascondiEsito();
  e.dataset.esito = consiglio ? "male" : "bene";
  e.style.setProperty("--dura", `${dura}s`);
  mostraTesto(e.querySelector("p"), consiglio ?? "");
  void e.offsetWidth; // cosi' l'animazione riparte anche se la precedente non era finita
  e.hidden = false;
  esitoFino = performance.now() / 1000 + dura;
  esitoTimer = setTimeout(nascondiEsito, dura * 1000);
}
function nascondiEsito() {
  clearTimeout(esitoTimer);
  esitoFino = 0;
  $("esito").hidden = true;
}

/** Voce del motore: al conteggio aggiunge a che punto e' la serie. */
function parlaMotore(testo, clip) {
  if (/^n\d+$/.test(clip[0])) {
    mostraEsito(SUGGERIMENTI[clip[1]]);
    evento = percorso.dopoRep(motore.repCount);
    if (evento) {
      const [frase, nome] = FRASI_PERCORSO[evento];
      // "Ne mancano tre" al posto del complimento: chi va svelto altrimenti non fa in tempo a sentirlo
      const breve = evento === "tre" && motore.feedbackTono === "ok";
      testo = `${breve ? motore.repCount : testo}. ${frase}`;
      clip = [...(breve ? clip.slice(0, 1) : clip), nome];
    }
  }
  parla(testo, clip);
}

function iniziaRecupero(t) {
  percorso.iniziaRecupero(t);
  sospesi.length = 0;
  disegna(null);
  stato("", "lavoro");
  mostraAvviso(null);
  $("recSerie").textContent = `Serie ${percorso.serie} di ${percorso.obiettivo.serie} fatta`;
}
function riparti() {
  percorso.riparti();
  motore.nuovaSerie();
  schiena.azzera();
  annunci.azzera(performance.now() / 1000);
  $("numero").textContent = 0;
  $("recupero").hidden = true;
  parla("Si riparte, nuova serie!", ["riparti"]);
}
function cicloRecupero(t) {
  $("recupero").hidden = t < esitoFino; // prima l'esito dell'ultima ripetizione
  const cosa = percorso.controllaRecupero(t);
  if (cosa === "riparti") { riparti(); return; }
  if (cosa === "dieci") parla("Dieci secondi e si riparte", ["dieci"]);
  const s = orologio(percorso.restano(t));
  if ($("recTempo").textContent !== s) $("recTempo").textContent = s;
  $("recAnello").style.setProperty("--v", (percorso.fineRecupero - t) / percorso.obiettivo.recupero);
}

let ultimoVideoT = -1;
const sospesi = [];
function ciclo() {
  if (!attivo) return;
  requestAnimationFrame(ciclo);
  if (percorso.inRecupero) { cicloRecupero(performance.now() / 1000); return; }
  if (completo) { // obiettivo raggiunto: si chiude dopo l'esito dell'ultima ripetizione
    if (performance.now() / 1000 >= esitoFino) termina(true);
    return;
  }
  if (video.currentTime === ultimoVideoT || video.readyState < 2) return;
  ultimoVideoT = video.currentTime;
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { // anche se si ruota il telefono
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    adatta();
  }

  const t = performance.now() / 1000;
  const ris = pose.detectForVideo(video, istante());
  let lm2d = ris.landmarks[0];
  const lm3d = ris.worldLandmarks[0];
  const inMovimento = motore.state === "DISCESA" || motore.state === "RISALITA";
  if (lm2d && oggetti?.detectForVideo && guardiano.serveControllo(t, inMovimento) && !verifica(t, lm2d)) lm2d = null;

  let testo = "", tono = "avviso"; // senza una persona parla l'avviso, non lo stato
  const valida = guardiano.aggiorna(t, lm2d, Boolean(oggetti));
  // I fotogrammi visti prima della conferma servono comunque alla calibrazione
  if (valida || guardiano.inAttesa) sospesi.push([t, lm3d, lm2d, video.videoWidth / video.videoHeight]);
  else sospesi.length = 0;
  if (sospesi.length > 90) sospesi.shift();
  if (valida) {
    for (const f of sospesi.splice(0)) if (evento !== "serie" && evento !== "fine") motore.update(...f);
    if (motore.profilo) schiena.guarda(t, video, lm2d);
    if (motore.state === "DISCESA" || motore.state === "RISALITA") { // durante il movimento resta l'ultimo giudizio
      testo = ultimo.testo;
      tono = ultimo.tono;
    } else {
      testo = motore.feedbackText === PRONTO && !percorso.obiettivo.libero
        ? `Serie ${percorso.serie} di ${percorso.obiettivo.serie}, inizia pure`
        : MESSAGGI[motore.feedbackText] ?? frase(motore.feedbackText);
      tono = motore.feedbackTono;
      ultimo = { testo, tono };
    }
  }
  const manca = guardiano.manca(t, lm2d, valida), daDire = annunci.aggiorna(t, manca);
  mostraAvviso(manca);
  if (daDire) parla(...FRASI_AVVISI[daDire]);
  const visto = guardiano.confermata ? lm2d : null; // niente scheletro finche' non e' sicuro che sia una persona
  disegna(visto, visto && motore.profilo ? schiena.punti(t, visto, canvas.width, canvas.height) : null);
  stato(testo, tono);
  $("numero").textContent = motore.repCount;
  const cosa = evento;
  evento = null;
  if (cosa === "fine") completo = true;
  else if (cosa === "serie") iniziaRecupero(t);
}

let ultimo = { testo: "", tono: "lavoro" };
const PRONTO = "CALIBRATO! Inizia lo Squat";
const MESSAGGI = {
  "RESTA FERMO IN PIEDI (Calibrazione...)": "Mettiti in piedi e parti",
  [PRONTO]: "Inizia pure",
  "VISTA CAMBIATA: resta fermo un secondo": "Ti sei girato, continua pure",
  "Movimento troppo piccolo: non contato": "Troppo corto, non contato",
};
function frase(t) {
  const x = t.replace(/^REP \d+: (SQUAT )?/, "").replaceAll(" + ", ", ").toLowerCase();
  return maiuscola(x);
}

// ---------- Obiettivo ----------
const obiettivo = leggiObiettivo();
function mostraObiettivo() {
  const { libero, serie, reps, recupero, profondita } = obiettivo;
  $("obTitolo").textContent = libero ? "Squat liberi" : `${serie} serie da ${reps}`;
  $("obDettagli").textContent = (libero ? "Senza obiettivo" : `Recupero ${durata(recupero)}`) +
    (profondita === "parallelo" ? ", fino al parallelo" : ", mezzo squat");
  $("obNumeri").hidden = libero;
  $("vSerie").textContent = serie;
  $("vReps").textContent = reps;
  $("vRecupero").textContent = durata(recupero);
  for (const b of document.querySelectorAll("[data-passo]")) {
    const [nome, verso] = b.dataset.passo.split(" "), [min, max] = LIMITI[nome];
    b.disabled = obiettivo[nome] === (verso === "+" ? max : min);
  }
  for (const r of document.querySelectorAll('input[name="modo"]')) r.checked = (r.value === "libero") === libero;
  for (const r of document.querySelectorAll('input[name="profondita"]')) r.checked = r.value === profondita;
}
function cambiaObiettivo(cosa) {
  Object.assign(obiettivo, cosa);
  salvaObiettivo(obiettivo);
  mostraObiettivo();
}
for (const b of document.querySelectorAll("[data-passo]")) {
  const [nome, verso] = b.dataset.passo.split(" "), [min, max, passo] = LIMITI[nome];
  b.onclick = () => cambiaObiettivo({ [nome]: Math.min(max, Math.max(min, obiettivo[nome] + (verso === "+" ? passo : -passo))) });
}
for (const r of document.querySelectorAll('input[name="modo"]')) r.onchange = () => cambiaObiettivo({ libero: r.value === "libero" });
for (const r of document.querySelectorAll('input[name="profondita"]')) r.onchange = () => cambiaObiettivo({ profondita: r.value });

// ---------- Comandi ----------
function etichettaVoce() {
  $("btnVoce").querySelector("span").textContent = voceAttiva() ? "Voce" : "Muto";
  $("btnVoce").querySelector("use").setAttribute("href", voceAttiva() ? "#i-voce" : "#i-muto");
  $("btnVoce").setAttribute("aria-pressed", voceAttiva());
}
$("btnAvvia").onclick = avvia;
$("btnFine").onclick = () => termina(completo);
$("btnRiparti").onclick = riparti;
$("btnCalib").onclick = () => motore.resetCalibration();
$("btnCsv").onclick = scaricaCsv;
$("btnVoce").onclick = () => {
  sblocca();
  accendiVoce(!voceAttiva());
  parla("Eccomi, ci sono!", ["attiva"]);
  etichettaVoce();
};
// click e non change: ritoccando la voce gia' scelta la si riascolta
for (const radio of document.querySelectorAll('input[name="voce"]')) {
  radio.checked = radio.value === voceScelta();
  radio.onclick = () => {
    sblocca();
    scegliVoce(radio.value);
    accendiVoce(true);
    etichettaVoce();
    parla("Ciao! Alleniamoci insieme.", ["prova"]);
  };
}
const schede = [...document.querySelectorAll("[data-vista]")];
const barra = document.querySelector("#casa .barra"), selettore = barra.querySelector(".selettore");
const calmo = matchMedia("(prefers-reduced-motion: reduce)");
let scheda = 0;
function evidenzia(i) {
  schede.forEach((b, j) => { if (j === i) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
}
function vai(i) {
  const passi = Math.abs(i - scheda);
  barra.style.setProperty("--i", i);
  evidenzia(i);
  if (!passi) return;
  scheda = i;
  for (const [j, b] of schede.entries()) $(`v-${b.dataset.vista}`).hidden = j !== i;
  scrollTo(0, 0);
  // Mentre corre si allunga, come una goccia
  if (!calmo.matches) selettore.animate({ scale: ["1 1", `${1 + 0.14 * passi} .9`, "1 1"] }, { duration: 420, easing: "ease-out" });
}
schede.forEach((b, i) => { b.onclick = () => vai(i); });

// Il selettore si puo' anche trascinare: segue il dito e si aggancia alla scheda piu' vicina
let presa = null; // { x, i } dal tocco al rilascio; i resta null finche' non ci si muove davvero
barra.onpointerdown = (e) => { if (e.isPrimary && e.button === 0) presa = { x: e.clientX, i: null }; };
barra.onpointermove = (e) => {
  if (!presa || (presa.i === null && Math.abs(e.clientX - presa.x) < 8)) return;
  if (presa.i === null) { barra.setPointerCapture(e.pointerId); barra.classList.add("preso"); }
  const r = barra.getBoundingClientRect(), n = schede.length;
  presa.i = Math.min(n - 1, Math.max(0, ((e.clientX - r.left - 5) / (r.width - 10)) * n - 0.5));
  barra.style.setProperty("--i", presa.i);
  evidenzia(Math.round(presa.i));
};
function lascia(e) {
  if (!presa) return;
  const { i } = presa;
  presa = null;
  barra.classList.remove("preso");
  if (i !== null) vai(e.type === "pointerup" ? Math.round(i) : scheda);
}
barra.onpointerup = barra.onpointercancel = lascia;

document.addEventListener("visibilitychange", () => {
  if (attivo && document.visibilityState === "visible") tieniAcceso();
});

// ---------- Installazione ----------
let invito = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); invito = e; $("btnInstalla").hidden = false; });
addEventListener("appinstalled", () => { $("btnInstalla").hidden = true; });
$("btnInstalla").onclick = async () => {
  await invito?.prompt();
  invito = null;
  $("btnInstalla").hidden = true;
};
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
$("iosInstalla").hidden = !iOS || navigator.standalone === true;
navigator.serviceWorker?.register("sw.js").catch(console.error);
anticipa().catch(console.warn); // se fallisce si riprova al tocco di "Inizia allenamento"

etichettaVoce();
mostraObiettivo();
disegnaCasa();
attivaVetro();
