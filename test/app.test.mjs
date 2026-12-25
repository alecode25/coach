// L'app vera in Chrome: parte, conta, salva, e non scrive errori.
import test from "node:test";
import assert from "node:assert/strict";
import { allenatiDavantiAlMuro, apri } from "./chrome.mjs";

/** Prende il posto di MediaPipe: davanti alla webcam c'e' un corpo finto che fa tre squat e poi si ferma. */
const MEDIAPIPE_FINTO = (url, ruota) => `
import { corpo, discesa, piatta, IN_PIEDI } from "${url}corpo.mjs";
const FERMO = 2, DURATA = 2.5;
let inizio = null;
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const PoseLandmarker = { createFromOptions: async () => ({
  detectForVideo(immagine, t, fatto) {
    if (!(immagine instanceof HTMLVideoElement)) return fatto({ landmarks: [], worldLandmarks: [] });
    inizio ??= t;
    const s = (t - inizio) / 1000, giu = s < FERMO + 3 * DURATA ? discesa(s, FERMO, DURATA) : 0;
    const punti = corpo({ ruota: ${ruota}, ginocchio: IN_PIEDI - 92 * giu });
    fatto({ landmarks: [piatta(punti, immagine.videoWidth / immagine.videoHeight)], worldLandmarks: [punti] });
  },
}) };
export const ObjectDetector = { createFromOptions: async () => ({ detectForVideo: (v) => ({ detections: [
  { boundingBox: { originX: 0, originY: 0, width: v.videoWidth, height: v.videoHeight }, categories: [{ categoryName: "person", score: 0.9 }] },
] }) }) };`;

async function fingiMediaPipe(pagina, url, ruota) {
  await pagina.setBypassServiceWorker(true); // altrimenti le richieste non passano da qui
  await pagina.setRequestInterception(true);
  pagina.on("request", (r) => {
    const risposta = { status: 200, headers: { "access-control-allow-origin": "*" } };
    if (r.url().endsWith("/vision_bundle.mjs")) r.respond({ ...risposta, contentType: "text/javascript", body: MEDIAPIPE_FINTO(url, ruota) });
    else if (r.url().startsWith("https://storage.googleapis.com/")) r.respond({ ...risposta, body: "modello" });
    else r.continue();
  });
}

/** Segna ogni suono, con quante ripetizioni c'erano gia' e a che volume, e ogni pezzo di voce registrata, con inizio e durata. */
function ascolta() {
  window.suoni = [];
  window.frasi = [];
  const { start } = AudioScheduledSourceNode.prototype, { setValueAtTime } = AudioParam.prototype, parte = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (t, da, dura) { window.frasi.push({ t, dura, audio: this.context }); return parte.call(this, t, da, dura); };
  let volume = null;
  AudioParam.prototype.setValueAtTime = function (v, t) { volume = v; return setValueAtTime.call(this, v, t); };
  AudioScheduledSourceNode.prototype.start = function (t) {
    if (this instanceof OscillatorNode) window.suoni.push({ t, rep: +document.querySelector("#numero").textContent, volume });
    return start.call(this, t);
  };
}

const LATI = [
  { vista: "di fronte", ruota: 0, suoni: [0, 1, 2], esito: "SQUAT PERFETTO", frase: "Tutti perfetti.", consiglio: "Fai una serie anche di lato: solo da lì si vedono curva della schiena e testa.",
    controlli: [["Controllati", "Profondità, inclinazione della schiena, ginocchia, talloni"], ["Non controllati", "Curva della schiena, testa"]] },
  // MediaPipe finto non da' la sagoma: la curva della schiena non si puo' giudicare e l'app non deve dire "perfetti"
  { vista: "di profilo, senza sagoma e col suono spento", ruota: 90, suoni: [], esito: "NESSUN ERRORE", frase: "Nessun errore visto.",
    consiglio: "Di lato scendi con calma e tieni tutto il corpo nell'inquadratura. Fai una serie anche di fronte: solo da lì si vedono ginocchia e talloni.",
    controlli: [["Controllati", "Profondità, inclinazione della schiena, testa"], ["Non controllati", "Ginocchia, talloni, curva della schiena"]] },
];
for (const { vista, ruota, suoni, esito, frase, consiglio, controlli } of LATI) test(`tre squat ${vista}: li conta, li giudica, li salva e fa il riepilogo`, async () => {
  const { pagina, url, errori, chiudi } = await apri();
  try {
    await fingiMediaPipe(pagina, url, ruota);
    await pagina.evaluateOnNewDocument(ascolta);
    await pagina.goto(url);
    if (!suoni.length) {
      await pagina.click('[data-vista="voce"]');
      await pagina.click("#suono");
      await pagina.reload();
      assert.equal(await pagina.$eval("#suono", (e) => e.checked), false, "la scelta non resta salvata");
    }
    await pagina.evaluate(() => document.querySelector('input[name="modo"][value="libero"]').click());
    await pagina.click("#btnAvvia");
    const conto = () => pagina.$eval("#numero", (e) => e.textContent);
    await pagina.waitForFunction(() => document.querySelector("#numero").textContent === "3", { timeout: 40000, polling: 100 })
      .catch(async () => assert.fail(`dopo tre squat il conto e' ${await conto()}`));
    await new Promise((ok) => setTimeout(ok, 1500));
    assert.equal(await conto(), "3", "ne conta altri da fermo");
    await pagina.click("#btnFine");
    const { log, titolo, testo, dati, nota } = await pagina.evaluate(() => ({
      log: JSON.parse(localStorage.getItem("squat_log")),
      titolo: document.querySelector("#riepilogo[open] #rTitolo")?.textContent, testo: document.querySelector("#rTesto").textContent,
      dati: [...document.querySelectorAll("#rControlli div")].map((d) => [...d.children].map((x) => x.textContent)), nota: document.querySelector("#rConsiglio:not([hidden])")?.textContent,
    }));
    assert.deepEqual(log.map((r) => [r.rep, r.esito, r.persona]), [1, 2, 3].map((n) => [n, esito, 1]));
    assert.equal(titolo, "3 squat");
    assert.equal(testo, frase);
    assert.deepEqual(dati, controlli);
    assert.equal(nota, consiglio);
    assert.deepEqual(await pagina.evaluate(() => window.suoni.map((s) => s.rep)), suoni, "un suono per ripetizione, prima che venga contata");
    assert.deepEqual(errori, []);
  } finally { await chiudi(); }
});

test("suono di profondita': non ferma la voce, mentre parla e' piu' piano, e con Muto o spento tace", async () => {
  const { pagina, url, errori, chiudi } = await apri();
  try {
    await fingiMediaPipe(pagina, url, 0); // quelli veri, caricandosi, bloccano la pagina anche per 3 secondi: la frase finirebbe prima
    await pagina.evaluateOnNewDocument(ascolta);
    await pagina.goto(url);
    await pagina.click('[data-vista="voce"]');
    await pagina.click("#suono"); // spento
    await pagina.click("#suono"); // riacceso: si fa sentire
    await pagina.waitForFunction(() => window.suoni.length === 1, { timeout: 5000 });
    const { frase, durante, dopo, muto, spento, fermate } = await pagina.evaluate(async () => {
      const voce = await import("./voce.js"), { stop } = AudioScheduledSourceNode.prototype;
      const prova = () => { const n = window.suoni.length; voce.suonaProfondita(); return window.suoni.slice(n); };
      const finche = async (vero) => { for (let i = 0; i < 200 && !vero(); i++) await new Promise((ok) => setTimeout(ok, 50)); };
      let fermate = 0;
      AudioScheduledSourceNode.prototype.stop = function (...a) { if (this instanceof AudioBufferSourceNode) fermate++; return stop.apply(this, a); };
      await voce.preparaVoce();
      voce.parla("Ciao! Alleniamoci insieme.", ["prova"]);
      await finche(() => window.frasi.length);
      const { t, dura, audio } = window.frasi[0];
      await finche(() => audio.currentTime > t + 0.2);
      const durante = prova(), fermateDurante = fermate;
      await finche(() => audio.currentTime > t + dura + 0.2);
      const dopo = prova();
      voce.accendiVoce(false);
      const muto = prova();
      voce.accendiVoce(true);
      voce.accendiSuono(false);
      return { frase: [t, t + dura], durante, dopo, muto, spento: prova(), fermate: fermateDurante };
    });
    assert.deepEqual([durante.length, dopo.length], [1, 1]);
    assert.ok(durante[0].t > frase[0] && durante[0].t < frase[1] && dopo[0].t > frase[1], `frase ${frase}, suoni a ${durante[0].t} e ${dopo[0].t}: la prova non prova niente`);
    assert.equal(fermate, 0, "la frase viene interrotta");
    assert.ok(durante[0].volume < dopo[0].volume / 2, `volume ${durante[0].volume} mentre parla, ${dopo[0].volume} dopo`);
    assert.deepEqual([muto, spento], [[], []]);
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
