// L'app vera in Chrome: parte, conta, salva, e non scrive errori.
import test from "node:test";
import assert from "node:assert/strict";
import { allenatiDavantiAlMuro, apri } from "./chrome.mjs";

/** Prende il posto di MediaPipe: davanti alla webcam c'e' un corpo finto che fa tre squat e poi si ferma. */
const MEDIAPIPE_FINTO = (url) => `
import { corpo, discesa, piatta, IN_PIEDI } from "${url}corpo.mjs";
const FERMO = 2, DURATA = 2.5;
let inizio = null;
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const PoseLandmarker = { createFromOptions: async () => ({
  detectForVideo(immagine, t, fatto) {
    if (!(immagine instanceof HTMLVideoElement)) return fatto({ landmarks: [], worldLandmarks: [] });
    inizio ??= t;
    const s = (t - inizio) / 1000, giu = s < FERMO + 3 * DURATA ? discesa(s, FERMO, DURATA) : 0;
    const punti = corpo({ ruota: 90, ginocchio: IN_PIEDI - 92 * giu });
    fatto({ landmarks: [piatta(punti, immagine.videoWidth / immagine.videoHeight)], worldLandmarks: [punti] });
  },
}) };
export const ObjectDetector = { createFromOptions: async () => ({ detectForVideo: (v) => ({ detections: [
  { boundingBox: { originX: 0, originY: 0, width: v.videoWidth, height: v.videoHeight }, categories: [{ categoryName: "person", score: 0.9 }] },
] }) }) };`;

test("tre squat davanti alla webcam: li conta, li giudica, li salva e fa il riepilogo", async () => {
  const { pagina, url, errori, chiudi } = await apri();
  try {
    await pagina.setBypassServiceWorker(true); // altrimenti le richieste non passano da qui
    await pagina.setRequestInterception(true);
    pagina.on("request", (r) => {
      const risposta = { status: 200, headers: { "access-control-allow-origin": "*" } };
      if (r.url().endsWith("/vision_bundle.mjs")) r.respond({ ...risposta, contentType: "text/javascript", body: MEDIAPIPE_FINTO(url) });
      else if (r.url().startsWith("https://storage.googleapis.com/")) r.respond({ ...risposta, body: "modello" });
      else r.continue();
    });
    await pagina.goto(url);
    await pagina.evaluate(() => document.querySelector('input[name="modo"][value="libero"]').click());
    await pagina.click("#btnAvvia");
    const conto = () => pagina.$eval("#numero", (e) => e.textContent);
    await pagina.waitForFunction(() => document.querySelector("#numero").textContent === "3", { timeout: 40000, polling: 100 })
      .catch(async () => assert.fail(`dopo tre squat il conto e' ${await conto()}`));
    await new Promise((ok) => setTimeout(ok, 1500));
    assert.equal(await conto(), "3", "ne conta altri da fermo");
    await pagina.click("#btnFine");
    const { log, titolo, testo } = await pagina.evaluate(() => ({
      log: JSON.parse(localStorage.getItem("squat_log")),
      titolo: document.querySelector("#riepilogo[open] #rTitolo")?.textContent, testo: document.querySelector("#rTesto").textContent,
    }));
    assert.deepEqual(log.map((r) => [r.rep, r.esito, r.persona]), [1, 2, 3].map((n) => [n, "SQUAT PERFETTO", 1]));
    assert.equal(titolo, "3 squat");
    assert.equal(testo, "Tutti perfetti.");
    assert.deepEqual(errori, []);
  } finally { await chiudi(); }
});

test("con i modelli veri parte e senza nessuno davanti lo dice", async () => {
  const { pagina, url, errori, chiudi } = await apri();
  try {
    await pagina.goto(url);
    await allenatiDavantiAlMuro(pagina);
    assert.deepEqual(errori, []);
  } finally { await chiudi(); }
});
