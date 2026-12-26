// L'app vera in Chrome: parte, conta, salva, e non scrive errori.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

/** Segna quante ripetizioni c'erano gia' a ogni suono (le voci registrate non sono oscillatori). */
function ascolta() {
  window.suoni = [];
  const { start } = AudioScheduledSourceNode.prototype;
  AudioScheduledSourceNode.prototype.start = function (t) {
    if (this instanceof OscillatorNode) window.suoni.push(+document.querySelector("#numero").textContent);
    return start.call(this, t);
  };
}
/** Al posto delle casse, 3 secondi di audio calcolati: stessi campioni su ogni computer, anche lento. */
function senzaCasse() {
  window.AudioContext = class extends OfflineAudioContext {
    constructor() { super(1, 3 * 48000, 48000); window.casse = this; }
    get state() { return "running"; }
  };
}

const LATI = [
  { vista: "di fronte", ruota: 0, suoni: [0, 1, 2], esito: "SQUAT PERFETTO", frase: "Tutti perfetti.", consiglio: "Fai una serie anche di lato: solo da lì si vedono curva della schiena e testa.",
    controlli: [["Controllati", "Profondità, inclinazione della schiena, ginocchia, talloni"], ["Non controllati", "Curva della schiena, testa"]] },
  // MediaPipe finto non da' la sagoma: la curva della schiena non si puo' giudicare e l'app non deve dire "perfetti"
  { vista: "di profilo, senza sagoma e col suono spento", ruota: 90, suoni: [], esito: "NESSUN ERRORE", frase: "Nessun errore visto.",
    consiglio: "Di lato scendi con calma, tieni tutto il corpo nell'inquadratura e metti una maglia aderente. Fai una serie anche di fronte: solo da lì si vedono ginocchia e talloni.",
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
    assert.deepEqual(await pagina.evaluate(() => window.suoni), suoni, "un suono per ripetizione, prima che venga contata");
    assert.deepEqual(errori, []);
  } finally { await chiudi(); }
});

test("suono di profondita': si sente sopra la voce, che si abbassa ma non si ferma; con Muto o spento tace", async () => {
  const { pagina, url, errori, chiudi } = await apri();
  try {
    await fingiMediaPipe(pagina, url, 0);
    await pagina.evaluateOnNewDocument(ascolta);
    await pagina.evaluateOnNewDocument(senzaCasse);
    await pagina.goto(url);
    await pagina.click('[data-vista="voce"]');
    await pagina.click("#suono"); // spento
    await pagina.click("#suono"); // riacceso: si fa sentire
    await pagina.waitForFunction(() => window.suoni.length === 1, { timeout: 5000 });
    for (const nome of ["serena", "giovanni"]) {
      const m = await pagina.evaluate(async (nome) => {
        let n = 0;
        /** Cosa esce dalle casse con una frase di 2,4 secondi, il suono dopo un secondo, o tutti e due. */
        const registra = async ({ frase = true, suono = true, voceAccesa = true, suonoAcceso = true }) => {
          const voce = await import(`./voce.js?${nome}${n++}`);
          voce.scegliVoce(nome);
          voce.accendiVoce(true);
          voce.sblocca();
          const { casse } = window, clip = [], { start } = AudioBufferSourceNode.prototype;
          await voce.preparaVoce();
          AudioBufferSourceNode.prototype.start = function (...a) { clip.push(this); return start.apply(this, a); };
          if (frase) voce.parla("Ciao! Alleniamoci insieme.", ["prova"]);
          for (let i = 0; i < 100 && frase && !clip.length; i++) await new Promise((ok) => setTimeout(ok, 20));
          AudioBufferSourceNode.prototype.start = start;
          voce.accendiSuono(suonoAcceso);
          if (!voceAccesa) voce.accendiVoce(false);
          if (suono) casse.suspend(1).then(() => { voce.suonaProfondita(); OfflineAudioContext.prototype.resume.call(casse); });
          return (await casse.startRendering()).getChannelData(0);
        };
        const forza = (x, da, a) => { const y = x.slice(da * 48000, a * 48000); return Math.sqrt(y.reduce((s, v) => s + v * v, 0) / y.length); };
        const picco = (x) => x.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
        const voce = await registra({ suono: false }), suono = await registra({ frase: false }), insieme = await registra({});
        const sotto = insieme.map((v, i) => v - suono[i]); // la voce mentre c'e' il suono
        return {
          voce: Math.max(...Array.from({ length: 22 }, (_, i) => forza(voce, i / 10, i / 10 + 0.2))), suono: forza(suono, 1.02, 1.22), picco: picco(insieme),
          durante: forza(sotto, 1.06, 1.3) / forza(voce, 1.06, 1.3), dopo: forza(sotto, 1.7, 2.4) / forza(voce, 1.7, 2.4),
          muto: picco(await registra({ voceAccesa: false })), spento: picco(await registra({ frase: false, suonoAcceso: false })),
        };
      }, nome), come = `${nome}: ${JSON.stringify(m)}`;
      assert.ok(m.suono > 1.5 * m.voce, `il suono non copre la voce. ${come}`);
      assert.ok(m.durante < 0.4, `la voce non si abbassa. ${come}`);
      assert.ok(Math.abs(m.dopo - 1) < 0.02, `la frase non riprende come prima. ${come}`);
      assert.ok(m.picco < 1, `la somma e' troppo forte e gracchia. ${come}`);
      assert.deepEqual([m.muto, m.spento], [0, 0], come);
    }
    assert.deepEqual(errori, []);
  } finally { await chiudi(); }
});

test("andamento nel riepilogo: toccando una barra il suo valore resta scritto anche alzando il dito", async () => {
  const { pagina, url, errori, chiudi } = await apri();
  try {
    await pagina.setBypassServiceWorker(true);
    await pagina.setRequestInterception(true);
    const app = readFileSync(new URL("../web/app.js", import.meta.url), "utf8") + "\nwindow.disegnaAndamento = disegnaAndamento;";
    pagina.on("request", (r) => (r.url().endsWith("/app.js") ? r.respond({ status: 200, contentType: "text/javascript", body: app }) : r.continue()));
    await pagina.setViewport({ width: 390, height: 844, hasTouch: true, isMobile: true });
    await pagina.goto(url);
    await pagina.waitForFunction(() => window.disegnaAndamento);
    // Due serie da 8 uguali: si risale sempre piu' piano e si scende sempre meno
    const apriRiepilogo = (quanti) => pagina.evaluate((quanti) => {
      window.disegnaAndamento(Array.from({ length: quanti }, (_, i) => ({ serie: i < 8 ? 1 : 2, rep: (i % 8) + 1, vista: "fronte", discesa_s: 0.5, risalita_gradi_s: 200 - 20 * (i % 8), min_knee_angle: 80 + 3 * (i % 8) })));
      if (!document.querySelector("#riepilogo").open) document.querySelector("#riepilogo").showModal();
      return document.querySelector("#rAndamento").hidden;
    }, quanti);
    assert.equal(await apriRiepilogo(3), true, "tre squat non fanno un andamento");
    assert.equal(await apriRiepilogo(16), false);
    await pagina.evaluate(() => Promise.all(document.querySelector("#riepilogo").getAnimations({ subtree: true }).map((a) => a.finished)));
    const note = () => pagina.$$eval(".grafico small", (e) => e.map((x) => x.textContent));
    const tocca = async (grafico, barra) => {
      const [x, y] = await pagina.$$eval(".barre", (e, g, b) => { const r = e[g].querySelectorAll("i")[b].getBoundingClientRect(); return [(r.left + r.right) / 2, e[g].getBoundingClientRect().top + 5]; }, grafico, barra);
      await pagina.touchscreen.tap(x, y);
    };
    const ferme = ["100% = i tuoi primi squat", "Barra più alta = più in basso"];
    assert.deepEqual(await note(), ferme);
    await tocca(0, 6);
    assert.deepEqual(await note(), ["Serie 1, squat 7: 44%", ferme[1]]);
    await tocca(1, 9);
    assert.deepEqual(await note(), [ferme[0], "Serie 2, squat 2: ginocchio a 83 gradi"], "una scelta alla volta");
    await pagina.keyboard.press("ArrowRight");
    assert.equal((await note())[1], "Serie 2, squat 3: ginocchio a 86 gradi");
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
