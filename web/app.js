import { SquatEngine } from "./engine.js";
import { parla, zitto, sblocca, cambiaVoce, voceAttiva, suAvviso } from "./voce.js";
import { anima } from "./figura.js";

const CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
const MODELLO = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";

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
let serie = []; // ripetizioni dell'allenamento in corso
const pulita = (r) => r.esito === "SQUAT PERFETTO";

function salva(riga) {
  log.push(riga);
  serie.push(riga);
  try { localStorage.setItem(CHIAVE, JSON.stringify(log)); } catch { /* memoria piena */ }
  disegnaDischi($("dischi"), 30);
}

function disegnaDischi(el, max) {
  el.replaceChildren(...serie.slice(-max).map((r) => {
    const i = document.createElement("i");
    if (pulita(r)) i.className = "ok";
    return i;
  }));
}

function disegnaStorico() {
  const giorni = new Map();
  for (const r of log) {
    const g = new Date(r.timestamp * 1000).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
    if (!giorni.has(g)) giorni.set(g, []);
    giorni.get(g).push(r);
  }
  $("storico").hidden = !log.length;
  $("giorni").replaceChildren(...[...giorni].reverse().slice(0, 7).map(([giorno, reps]) => {
    const li = document.createElement("li");
    const nome = document.createElement("strong"), nota = document.createElement("small"), n = document.createElement("b");
    nome.textContent = giorno[0].toUpperCase() + giorno.slice(1);
    nota.textContent = `${reps.filter(pulita).length} su ${reps.length} perfetti`;
    n.textContent = reps.length;
    li.append(nome, nota, n);
    return li;
  }));
}

function scaricaCsv() {
  const colonne = ["timestamp", "rep", "min_knee_angle", "hip_knee_diff_m", "max_heel_lift_m",
    "min_knee_ratio", "torso_excess_deg", "esito"];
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
function disegna(lm) {
  const w = canvas.width, h = canvas.height, s = Math.max(w, h) / 1280;
  ctx.clearRect(0, 0, w, h);
  if (!lm) return;
  const ok = (i) => (lm[i].visibility ?? 0) > 0.5;
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 7 * s; ctx.lineCap = "round";
  for (const [a, b] of LINEE) {
    if (ok(a) && ok(b)) {
      ctx.beginPath(); ctx.moveTo(lm[a].x * w, lm[a].y * h); ctx.lineTo(lm[b].x * w, lm[b].y * h); ctx.stroke();
    }
  }
  ctx.fillStyle = "#f6b80c";
  for (const i of PUNTI) {
    if (ok(i)) { ctx.beginPath(); ctx.arc(lm[i].x * w, lm[i].y * h, 9 * s, 0, 7); ctx.fill(); }
  }
}

// ---------- Avvio e fine ----------
let pose = null, motore = null, attivo = false, blocco = null;

async function caricaModello() {
  if (pose) return;
  const { PoseLandmarker, FilesetResolver } = await import(`${CDN}/vision_bundle.mjs`);
  const fileset = await FilesetResolver.forVisionTasks(`${CDN}/wasm`);
  const crea = (delegate) => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODELLO, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.6,
    minTrackingConfidence: 0.6,
  });
  pose = await crea("GPU").catch(() => crea("CPU"));
}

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
  btn.textContent = pose ? "Accendo la fotocamera…" : "Carico il coach…";
  $("errore").hidden = true;
  // Prima di ogni attesa: su iPhone la voce si sblocca solo dentro il tocco
  sblocca();
  parla("Mettiti in posizione");
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
    });
    await video.play();
    await caricaModello();
  } catch (e) {
    console.error(e);
    spegniCamera();
    mostraTesto($("errore"), spiega(e));
    return;
  } finally {
    btn.disabled = false;
    btn.textContent = "Inizia allenamento";
  }
  serie = [];
  motore = new SquatEngine({ parla, salva });
  disegnaDischi($("dischi"), 30);
  $("casa").hidden = true;
  $("allenamento").hidden = false;
  attivo = true;
  tieniAcceso();
  requestAnimationFrame(ciclo);
}

function termina() {
  attivo = false;
  zitto();
  spegniCamera();
  blocco?.release();
  blocco = null;
  $("allenamento").hidden = true;
  $("casa").hidden = false;
  disegnaStorico();
  if (!serie.length) return;

  const buone = serie.filter(pulita).length;
  const errori = {};
  for (const r of serie) if (!pulita(r)) for (const e of r.esito.split(" + ")) errori[e] = (errori[e] || 0) + 1;
  const peggiore = Object.entries(errori).sort((a, b) => b[1] - a[1])[0];
  $("rTitolo").textContent = `${serie.length} squat`;
  $("rTesto").textContent = peggiore
    ? `${buone} su ${serie.length} perfetti. Da correggere: ${peggiore[0].toLowerCase()} (${peggiore[1]} ${peggiore[1] === 1 ? "volta" : "volte"}).`
    : "Tutti perfetti.";
  disegnaDischi($("rDischi"), 24);
  $("riepilogo").showModal();
}

let ultimoVideoT = -1;
function ciclo() {
  if (!attivo) return;
  requestAnimationFrame(ciclo);
  if (video.currentTime === ultimoVideoT || video.readyState < 2) return;
  ultimoVideoT = video.currentTime;
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { // anche se si ruota il telefono
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }

  const adesso = performance.now();
  const ris = pose.detectForVideo(video, adesso);
  let testo = "Inquadra tutto il corpo", colore = "#a84a00", info = "";
  const lm2d = ris.landmarks[0], lm3d = ris.worldLandmarks[0];
  disegna(lm2d);
  // Almeno una caviglia visibile, altrimenti le misure non hanno senso
  if (lm2d && lm3d && Math.max(lm2d[27].visibility, lm2d[28].visibility) >= 0.45) {
    const angolo = motore.update(adesso / 1000, lm3d, lm2d, video.videoWidth / video.videoHeight);
    const t = motore.feedbackText.replace(/^REP \d+: /, "").toLowerCase();
    testo = t[0].toUpperCase() + t.slice(1);
    colore = motore.feedbackColor;
    info = `Ginocchio ${Math.round(angolo)}°, ${motore.profilo ? "di profilo" : "di fronte"}`;
  }
  if ($("stato").textContent !== testo) $("stato").textContent = testo;
  $("pannello").style.setProperty("--stato", colore);
  $("info").textContent = info;
  $("numero").textContent = motore.repCount;
}

// ---------- Comandi ----------
function etichettaVoce() {
  $("btnVoce").textContent = voceAttiva() ? "Voce attiva" : "Voce spenta";
  $("btnVoce").setAttribute("aria-pressed", voceAttiva());
}
$("btnAvvia").onclick = avvia;
$("btnFine").onclick = termina;
$("btnCalib").onclick = () => motore.resetCalibration();
$("btnCsv").onclick = scaricaCsv;
$("btnVoce").onclick = () => {
  sblocca();
  if (cambiaVoce()) parla("Voce attiva");
  etichettaVoce();
};
$("btnProva").onclick = () => {
  sblocca();
  if (!voceAttiva()) { cambiaVoce(); etichettaVoce(); }
  parla("Ciao, sono il tuo coach. Scendi di più!");
};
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

etichettaVoce();
disegnaStorico();
anima($("figura"));
