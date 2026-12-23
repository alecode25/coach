// Caricamento dei modelli MediaPipe: parte in anticipo e in parallelo, cosi' al tocco e' gia' pronto.
import { MODELLO, ORT } from "./schiena.js";

const CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
const BASE = "https://storage.googleapis.com/mediapipe-models";
const POSA = `${BASE}/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task`;
const OGGETTI = `${BASE}/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite`;

let posa = null, oggetti = null; // promesse in corso o concluse
let quota = 0, avvisa = () => {};

/** fn(percentuale) durante lo scaricamento del modello della posa. */
export const suProgresso = (fn) => { avvisa = fn; fn(quota); };

async function scarica(url, progresso) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const totale = +r.headers.get("content-length");
  if (!progresso || !totale || !r.body) return new Uint8Array(await r.arrayBuffer());
  const pezzi = [], lettore = r.body.getReader();
  let n = 0;
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    pezzi.push(value);
    n += value.length;
    progresso(Math.min(100, Math.round((100 * n) / totale)));
  }
  const dati = new Uint8Array(n);
  let i = 0;
  for (const p of pezzi) { dati.set(p, i); i += p.length; }
  return dati;
}

let motore = null;
function caricaMotore() {
  motore ??= import(`${CDN}/vision_bundle.mjs`)
    .then(async (mp) => ({ mp, file: await mp.FilesetResolver.forVisionTasks(`${CDN}/wasm`) }))
    .catch((e) => { motore = null; throw e; });
  return motore;
}

const conRipiego = (crea) => crea("GPU").catch(() => crea("CPU"));

/** Posa di un'immagine: { lm2d, lm3d, extra }. La sagoma vale solo dentro usa(sagoma, lm2d), il cui risultato torna in extra. */
export function guardaPosa(p, immagine, usa = () => null) {
  let esito = {};
  p.detectForVideo(immagine, istante(), (r) => {
    const lm2d = r.landmarks[0];
    esito = { lm2d, lm3d: r.worldLandmarks[0], extra: lm2d ? usa(r.segmentationMasks?.[0], lm2d) : null };
  });
  return esito;
}

export function caricaPosa() {
  posa ??= (async () => {
    const dati = scarica(POSA, (p) => { quota = p; avvisa(p); });
    dati.catch(() => {}); // l'errore arriva comunque da await qui sotto
    const { mp, file } = await caricaMotore();
    const modelAssetBuffer = await dati;
    const p = await conRipiego((delegate) => mp.PoseLandmarker.createFromOptions(file, {
      baseOptions: { modelAssetBuffer: modelAssetBuffer.slice(), delegate },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.7,
      minPosePresenceConfidence: 0.6,
      minTrackingConfidence: 0.6,
      outputSegmentationMasks: true, // per la schiena di profilo (sagoma.js)
    }));
    guardaPosa(p, nero()); // il primo fotogramma e' lento: meglio adesso
    return p;
  })().catch((e) => { posa = null; quota = 0; throw e; });
  return posa;
}

/** Rilevatore di oggetti: distingue le persone da animali e mobili. */
export function caricaOggetti() {
  oggetti ??= (async () => {
    const dati = scarica(OGGETTI);
    dati.catch(() => {});
    const { mp, file } = await caricaMotore();
    const o = await mp.ObjectDetector.createFromOptions(file, {
      baseOptions: { modelAssetBuffer: await dati, delegate: "CPU" }, // modello int8: pensato per la CPU
      runningMode: "VIDEO",
      scoreThreshold: 0.2,
      maxResults: 8,
    });
    o.detectForVideo(nero(), istante());
    return o;
  })().catch((e) => { oggetti = null; throw e; });
  return oggetti;
}

/** Mette in cache il modello della schiena senza avviarlo: serve solo a chi si allena di profilo. */
async function scaricaSchiena() {
  if (!navigator.serviceWorker?.controller) return; // senza service worker non resterebbe salvato
  for (const url of [MODELLO, `${ORT}/ort.wasm.bundle.min.mjs`, `${ORT}/ort-wasm-simd-threaded.wasm`]) await scarica(url);
}

// MediaPipe rifiuta istanti uguali o precedenti, e alcuni browser arrotondano l'orologio al millisecondo
let ultimo = 0;
export const istante = () => (ultimo = Math.max(ultimo + 1, performance.now()));

/** Immagine nera: scalda i modelli e fa dimenticare a MediaPipe la posa che stava seguendo. */
export function nero(w = 256, h = 256) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d").fillRect(0, 0, w, h);
  return c;
}

/** Scarica tutto con la pagina ferma, dopo che il service worker puo' salvarlo per l'uso offline. */
export async function anticipa() {
  if (navigator.connection?.saveData) return;
  const sw = navigator.serviceWorker;
  if (sw && !sw.controller) {
    await Promise.race([new Promise((r) => sw.addEventListener("controllerchange", r, { once: true })),
      new Promise((r) => setTimeout(r, 4000))]);
  }
  await caricaPosa();
  await caricaOggetti();
  await scaricaSchiena();
}
