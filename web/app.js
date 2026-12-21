import { PoseLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs";
import { SquatEngine } from "./engine.js";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const MODELLO = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task";

const $ = (id) => document.getElementById(id);
const video = $("video"), canvas = $("canvas"), ctx = canvas.getContext("2d");

// ---------- Voce ----------
let voceAttiva = true;
function parla(testo) {
  if (!voceAttiva || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel(); // interrompe la frase precedente
  const u = new SpeechSynthesisUtterance(testo);
  u.lang = "it-IT";
  const voce = speechSynthesis.getVoices().find((v) => v.lang.startsWith("it"));
  if (voce) u.voice = voce;
  u.rate = 1.05;
  speechSynthesis.speak(u);
}

// ---------- Storico (salvato nel browser, scaricabile in CSV) ----------
const CHIAVE = "squat_log";
const log = JSON.parse(localStorage.getItem(CHIAVE) || "[]");
function salva(riga) {
  log.push(riga);
  localStorage.setItem(CHIAVE, JSON.stringify(log));
}
function scaricaCsv() {
  const colonne = ["timestamp", "rep", "min_knee_angle", "hip_knee_diff_m", "max_heel_lift_m",
    "min_knee_ratio", "torso_excess_deg", "esito"];
  const righe = [colonne.join(","), ...log.map((r) => colonne.map((c) => JSON.stringify(r[c] ?? "")).join(","))];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([righe.join("\n")], { type: "text/csv" }));
  a.download = "log_allenamento.csv";
  a.click();
}

const motore = new SquatEngine({ parla, salva });

// ---------- Scheletro ----------
const PUNTI = [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const LINEE = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32]];
function disegna(lm) {
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (!lm) return;
  const ok = (i) => (lm[i].visibility ?? 0) > 0.5;
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 3;
  for (const [a, b] of LINEE) {
    if (ok(a) && ok(b)) {
      ctx.beginPath(); ctx.moveTo(lm[a].x * w, lm[a].y * h); ctx.lineTo(lm[b].x * w, lm[b].y * h); ctx.stroke();
    }
  }
  ctx.fillStyle = "#ffdc00";
  for (const i of PUNTI) {
    if (ok(i)) { ctx.beginPath(); ctx.arc(lm[i].x * w, lm[i].y * h, 5, 0, 7); ctx.fill(); }
  }
}

// ---------- Avvio ----------
let pose = null;
async function avvia() {
  $("btnAvvia").disabled = true;
  $("btnAvvia").textContent = "Caricamento...";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
    });
    video.srcObject = stream;
    await video.play();
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    // Il video e il canvas hanno la stessa proporzione: li allineiamo al riquadro
    const fileset = await FilesetResolver.forVisionTasks(WASM);
    pose = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODELLO, delegate: "GPU" },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6,
    });
  } catch (e) {
    $("btnAvvia").disabled = false;
    $("btnAvvia").textContent = "Riprova";
    $("stato").textContent = "Errore: " + (e.message || e) + " (serve il permesso alla fotocamera)";
    return;
  }
  $("avvio").remove();
  for (const id of ["btnCalib", "btnVoce", "btnCsv"]) $(id).disabled = false;
  parla("Pronto"); // sblocca la voce su iPhone, che richiede un gesto dell'utente
  requestAnimationFrame(ciclo);
}

let ultimoVideoT = -1, prima = performance.now(), fps = 0;
function ciclo() {
  requestAnimationFrame(ciclo);
  if (video.currentTime === ultimoVideoT || video.readyState < 2) return;
  ultimoVideoT = video.currentTime;

  const adesso = performance.now();
  const ris = pose.detectForVideo(video, adesso);
  let testo = "INQUADRA TUTTO IL CORPO", colore = "#ff8c00", info = "";

  if (ris.landmarks.length && ris.worldLandmarks.length) {
    const lm2d = ris.landmarks[0], lm3d = ris.worldLandmarks[0];
    disegna(lm2d);
    // Almeno una caviglia visibile, altrimenti le misure non hanno senso
    if (Math.max(lm2d[27].visibility, lm2d[28].visibility) >= 0.45) {
      const angolo = motore.update(adesso / 1000, lm3d, lm2d, video.videoWidth / video.videoHeight);
      testo = motore.feedbackText; colore = motore.feedbackColor;
      info = `${Math.round(angolo)}° · ${motore.profilo ? "PROFILO" : "FRONTE"}`;
    }
  } else {
    disegna(null);
  }

  fps = 0.9 * fps + 0.1 * (1000 / Math.max(adesso - prima, 1));
  prima = adesso;
  $("stato").textContent = testo;
  $("stato").style.background = colore;
  $("info").textContent = `${info}  ${Math.round(fps)} fps`;
  $("ultimo").textContent = motore.ultimoRisultato;
}

$("btnAvvia").onclick = avvia;
$("btnCalib").onclick = () => motore.resetCalibration();
$("btnCsv").onclick = scaricaCsv;
$("btnVoce").onclick = () => {
  voceAttiva = !voceAttiva;
  if (!voceAttiva) speechSynthesis.cancel();
  $("btnVoce").textContent = "Voce: " + (voceAttiva ? "on" : "off");
};
speechSynthesis?.getVoices?.(); // precarica le voci
