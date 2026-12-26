import { SquatEngine, troppoStorto } from "./engine.js";
import { parla, zitto, sblocca, preparaVoce, accendiVoce, voceAttiva, scegliVoce, voceScelta, suonaProfondita, accendiSuono, suonoAttivo, suAvviso } from "./voce.js";
import { attivaVetro } from "./vetro.js";
import { Guardiano, Annunci, riquadro, inComune } from "./persona.js";
import { Identita, leggiColori } from "./identita.js";
import { LIMITI, Percorso, leggiObiettivo, salvaObiettivo, durata, orologio } from "./obiettivo.js";
import { Sagoma } from "./sagoma.js";
import { leggiVerticale } from "./verticale.js";
import { PERFETTO, pulita, riassumi } from "./controlli.js";
import { descrivi, mediana, stanchezza, troppoVeloce, velocitaRelativa } from "./ritmo.js";
import { Scheletro } from "./scheletro.js";
import { limitiPer } from "./limiti.js";
import { QUANTI, cambi, leggiProva, salvaProva, valuta } from "./prova.js";
import { caricaPosa, caricaOggetti, anticipa, suProgresso, guardaPosa, istante, nero } from "./modelli.js";

const $ = (id) => document.getElementById(id);
const video = $("video"), canvas = $("canvas");

function mostraTesto(el, testo) {
  el.textContent = testo;
  el.hidden = !testo;
}
suAvviso((testo) => { mostraTesto($("avvisoCasa"), testo); mostraTesto($("avvisoVoce"), testo); });

// ---------- Storico (salvato nel browser, scaricabile in CSV) ----------
const CHIAVE = "squat_log";
let log = [];
try { log = JSON.parse(localStorage.getItem(CHIAVE)) || []; } catch { /* dati illeggibili: si riparte */ }
let fatte = []; // ripetizioni dell'allenamento in corso, solo di chi si sta allenando
let persona = 1, persone = 1; // chi si sta allenando, e quanti finora
let allenamento = 0; // quando e' cominciato, in secondi: nel CSV tiene insieme le sue righe
const scriviLog = () => { try { localStorage.setItem(CHIAVE, JSON.stringify(log)); } catch { /* memoria piena */ } };

const prove = leggiProva(); // squat di prova gia' fatti, da cui i limiti su misura
let prova = null;    // squat di prova in corso: { lato, squat, zittoFino, riuscita }
let registro = null; // raccolta dati in corso (raccolta.js)

function salva(rep, misure) {
  if (registro) return; // serie fatte apposta, anche sbagliate: non sono allenamenti
  if (prova) {
    prova.squat.push(misure);
    prova.girato = rep.vista !== prova.lato;
    if (prova.girato || prova.squat.length === QUANTI) evento = "prova";
    return;
  }
  const riga = { ...rep, allenamento, serie: percorso.serie, persona, ...(suMisura() && prove[rep.vista] && { su_misura: "si" }) };
  chi.prima = null; // il nuovo ha cominciato: chi c'era prima ripartira' da zero
  log.push(riga);
  fatte.push(riga);
  scriviLog();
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

  mostraProve();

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
      el("small", `${percento(reps)} senza errori`), el("b", reps.length));
    return li;
  }));
}

function scaricaCsv() {
  const colonne = ["timestamp", "rep", "min_knee_angle", "hip_knee_diff_m", "max_heel_lift_m",
    "min_knee_ratio", "torso_excess_deg", "esito", "serie", "persona", "telefono_storto_deg", "testa_in_avanti_deg", "sporgenza_schiena", "spessore_schiena", "ginocchio_punta", "ginocchio_lato", "vista", "controllati",
    "discesa_s", "risalita_s", "risalita_gradi_s", "allenamento", "squat_veri", "su_misura"];
  const righe = [colonne.join(","), ...log.map((r) => colonne.map((c) => JSON.stringify(r[c] ?? "")).join(","))];
  scarica("log_allenamento.csv", righe.join("\n"), "text/csv");
}
function scarica(nome, testo, tipo) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([testo], { type: tipo }));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Avvio e fine ----------
let pose = null, oggetti = null, motore = null, percorso = null, attivo = false, blocco = null;
let evento = null; // cosa succede dopo la ripetizione appena contata
let completo = false; // ultima ripetizione dell'ultima serie fatta
const guardiano = new Guardiano(), annunci = new Annunci(), chi = new Identita();
const scheletro = new Scheletro(canvas), sagoma = new Sagoma();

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

/** I limiti su misura sono di chi ha fatto la prova, cioe' del primo che si allena: per chi gli da' il cambio valgono quelli di tutti. */
const suMisura = () => !prova && !registro && persona === 1;
const limiti = () => limitiPer(obiettivo.profondita, suMisura() ? prove : {});

/** Allenamento; oppure lato: "fronte" o "profilo", per gli squat di prova; oppure serie: il Registro di una raccolta dati. */
async function avvia({ lato = null, serie = null } = {}) {
  const btn = $("btnAvvia");
  btn.disabled = true;
  btn.textContent = "Un attimo…";
  $("errore").hidden = true;
  // Prima di ogni attesa: su iPhone la voce si sblocca solo dentro il tocco
  sblocca();
  parla(...(lato ? METTITI[lato] : ["Mettiti in posizione", ["posizione"]]));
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
  persona = persone = 1;
  allenamento = Math.round(Date.now() / 1000);
  prova = lato && { lato, squat: [], zittoFino: 0, riuscita: false };
  registro = serie;
  chi.azzera();
  nota = null;
  percorso = new Percorso({ ...obiettivo, libero: obiettivo.libero || Boolean(prova ?? registro) });
  evento = null;
  completo = false;
  nascondiEsito();
  motore = new SquatEngine({ parla: parlaMotore, salva, arrivato, limiti: limiti(),
    verticale: (lm, atteso) => { const gradi = leggiVerticale(video, lm, atteso); return registro ? registro.pendenza(gradi) : gradi; } });
  annunci.azzera(performance.now() / 1000);
  $("recupero").hidden = true;
  guardiano.azzera();
  sagoma.azzera();
  sospesi.length = recenti.length = 0;
  ultimo = { testo: "", tono: "lavoro" };
  ultimoVideoT = -1;
  scheletro.azzera();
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
  if (prova) {
    if (prova.riuscita) mostraProva(prova.lato);
    return;
  }
  if (registro) { chiediVeri(registro); return; }
  if (!fatte.length && chi.prima) { // un altro si e' messo davanti senza fare squat: conta chi c'era prima
    ({ fatte } = chi.prima);
    percorso.serie = chi.prima.serie;
  }
  if (!fatte.length) return;
  if (!completato) parla("Ottimo lavoro!", ["fine"]);

  const { libero, serie } = percorso.obiettivo, finite = completato || percorso.inRecupero ? percorso.serie : percorso.serie - 1;
  $("rTitolo").textContent = `${fatte.length} squat`;
  $("rTesto").textContent = (libero ? "" : completato ? "Obiettivo raggiunto. " : `Serie complete: ${finite} di ${serie}. `) +
    (fatte.every((r) => r.esito === PERFETTO) ? "Tutti perfetti." : fatte.every(pulita) ? "Nessun errore visto." : `${percento(fatte)} senza errori.`);
  $("rErrori").replaceChildren(...contaErrori(fatte).map(([nome, n]) => {
    const li = el("li");
    li.append(el("span", nome), el("b", n));
    return li;
  }));
  disegnaAndamento(fatte);
  const { si, inParte, no, consigli } = riassumi(fatte);
  $("rControlli").replaceChildren(...[["Controllati", si], ["Controllati in parte", inParte], ["Non controllati", no]].filter(([, nomi]) => nomi.length).map(([titolo, nomi]) => {
    const riga = el("div");
    riga.append(el("dt", titolo), el("dd", maiuscola(nomi.join(", "))));
    return riga;
  }));
  mostraTesto($("rConsiglio"), consigli.join(" "));
  chiediVeri();
}

// ---------- Quanti squat erano davvero ----------
let veri = null; // { n, cambiato, salvato, salva }
/** Apre il riepilogo con la domanda. La risposta va nel CSV, o nel file della raccolta: solo cosi' si sa se il conto e' giusto. */
function chiediVeri(raccolta = null) {
  const contati = raccolta ? motore.repCount : fatte.length, righe = fatte;
  $("riepilogo").classList.toggle("soloVeri", Boolean(raccolta));
  if (raccolta) $("rTitolo").textContent = `${contati} ${contati === 1 ? "contato" : "contati"}`;
  veri = { n: contati, cambiato: false, salvato: false, salva: () => {
    if (raccolta) { scarica(`raccolta-${raccolta.persona}-${raccolta.tipo}-${Date.now()}.json`, JSON.stringify(raccolta.file(contati, veri.n)), "application/json"); return; }
    for (const r of righe) r.squat_veri = veri.n;
    scriviLog();
  } };
  mostraVeri();
  $("riepilogo").showModal();
}
function mostraVeri() {
  const { n, salvato } = veri;
  $("vVeri").textContent = n;
  $("btnVeriMeno").disabled = n === 0;
  $("btnVeri").disabled = salvato && !registro;
  // Nella raccolta la serie esiste solo qui: il pulsante grande la scarica, per perderla bisogna volerlo
  $("btnVeri").textContent = registro ? (salvato ? "Riscarica" : "Butta via") : salvato ? "Salvato" : "Conferma";
  $("btnChiudi").textContent = registro && !salvato ? "Scarica" : "Chiudi";
}
function cambiaVeri(verso) {
  Object.assign(veri, { n: veri.n + verso, cambiato: true, salvato: false });
  mostraVeri();
}
function confermaVeri() {
  veri.salva();
  Object.assign(veri, { cambiato: false, salvato: true });
  mostraVeri();
}

// ---------- Andamento ----------
const BARRE = 36; // quante ce ne stanno: con piu' ripetizioni ogni barra ne riassume alcune
const perSerie = (reps) => [...new Set(reps.map((r) => r.serie))].map((n) => reps.filter((r) => r.serie === n));

/** Una barra per ripetizione, serie dopo serie. Toccandola, o con le frecce, si legge il suo valore al posto della nota.
 *  valori: uno per ripetizione, null se non misurato; alto(v): altezza della barra; leggi(v): il valore a parole. */
function grafico(titolo, nota, reps, valori, alto, leggi) {
  const box = el("div", "", "grafico"), barre = el("div", "", "barre"), testo = el("small", nota), passo = Math.ceil(reps.length / BARRE);
  const massimo = Math.max(...valori.filter(Number.isFinite).map(alto)), voci = new Map();
  let i = 0;
  for (const serie of perSerie(reps)) {
    const gruppo = el("div");
    gruppo.style.setProperty("--n", Math.ceil(serie.length / passo));
    for (let da = 0; da < serie.length; da += passo) {
      const pezzo = serie.slice(da, da + passo), v = valori.slice(i, i += pezzo.length).filter(Number.isFinite), barra = el("i");
      const quali = pezzo.length > 1 ? `squat ${pezzo[0].rep}-${pezzo.at(-1).rep}` : `squat ${pezzo[0].rep}`;
      barra.style.setProperty("--v", v.length ? alto(mediana(v)) / massimo : 0);
      voci.set(barra, `Serie ${serie[0].serie}, ${quali}: ${v.length ? leggi(mediana(v)) : "non misurato"}`);
      gruppo.append(barra);
    }
    barre.append(gruppo);
  }
  const tutte = [...voci.keys()];
  let scelta = null;
  const scegli = (barra) => {
    scelta?.classList.remove("scelta");
    scelta = barra;
    scelta?.classList.add("scelta");
    testo.textContent = scelta ? voci.get(scelta) : nota;
  };
  // Le barre sono sottili: vale quella piu' vicina al dito, a qualunque altezza
  const vicina = (x) => tutte.reduce((a, b) => { const d = (e) => { const r = e.getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - x); }; return d(b) < d(a) ? b : a; });
  barre.onpointermove = (e) => scegli(vicina(e.clientX));
  // Alzando il dito il valore resta, finche' non si tocca altro: il fuoco serve a questo. Se il dito scorre la pagina non era una scelta
  barre.onpointerdown = (e) => { barre.focus({ preventScroll: true }); scegli(vicina(e.clientX)); };
  barre.onpointerleave = (e) => { if (e.pointerType === "mouse") scegli(null); };
  barre.onpointercancel = barre.onblur = () => scegli(null);
  barre.onkeydown = (e) => {
    const verso = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!verso) return;
    e.preventDefault();
    scegli(tutte[Math.min(tutte.length - 1, Math.max(0, scelta ? tutte.indexOf(scelta) + verso : 0))]);
  };
  barre.tabIndex = 0;
  barre.setAttribute("role", "group");
  barre.setAttribute("aria-label", `${titolo}, una barra per squat: usa le frecce`);
  testo.setAttribute("aria-live", "polite");
  box.append(el("h4", titolo), testo, barre);
  return box;
}

/** Come sono cambiate velocita' e profondita' durante l'allenamento. Con pochi squat misurati non c'e' un andamento. */
function disegnaAndamento(reps) {
  const velocita = velocitaRelativa(reps), discese = reps.filter((r) => Number.isFinite(r.discesa_s)), veloci = discese.filter(troppoVeloce).length;
  const abbastanza = reps.length >= 4 && velocita.filter(Number.isFinite).length >= 4;
  $("rAndamento").hidden = !abbastanza;
  if (!abbastanza) return;
  const stanche = perSerie(reps).map((serie) => [serie[0].serie, stanchezza(serie)]).filter(([, s]) => s);
  $("rStanchezza").replaceChildren(...stanche.map(([n, s]) => el("p", `Serie ${n}. ${descrivi(s)}`)),
    ...(stanche.length ? [el("p", "Può essere stanchezza: fai qualche ripetizione in meno o recupera di più.", "nota")] : []));
  $("rGrafici").replaceChildren(
    grafico("Velocità in risalita", "100% = i tuoi primi squat", reps, velocita, (v) => v, (v) => `${Math.round(v)}%`),
    grafico("Profondità", "Barra più alta = più in basso", reps, reps.map((r) => r.min_knee_angle), (v) => 180 - v, (v) => `ginocchio a ${Math.round(v)} gradi`));
  const media = discese.reduce((s, r) => s + r.discesa_s, 0) / discese.length;
  mostraTesto($("rDiscesa"), !discese.length ? "" : `Discesa: ${media.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} secondi in media` +
    (veloci ? `, troppo veloce ${veloci === 1 ? "una volta" : `${veloci} volte`}.` : "."));
}

/** Video a tutto schermo; intero solo se riempire lo schermo taglierebbe via troppa immagine. */
function adatta() {
  if (!video.videoWidth) return;
  const a = video.videoWidth / video.videoHeight, b = innerWidth / innerHeight;
  $("allenamento").classList.toggle("intera", Math.min(a / b, b / a) < 0.6);
}
addEventListener("resize", adatta);

// ---------- Squat di prova ----------
const METTITI = { fronte: ["Mettiti di fronte al telefono", ["difronte"]], profilo: ["Mettiti di lato", ["dilato"]] };
const MOTIVI = {
  diversi: ["Squat troppo diversi tra loro", "diversi"],
  angolo: ["Devi scendere di più", "profondo"],
  schiena: ["Tieni la schiena più dritta", "schiena"], sporgenza: ["Tieni la schiena più dritta", "schiena"],
  valgo: ["Porta le ginocchia in fuori", "ginocchia"], ginocchio: ["Porta le ginocchia in fuori", "ginocchia"],
  tallone: ["Tieni i talloni a terra", "talloni"],
  collo: ["Tieni la testa in linea con la schiena", "testa"],
};
const SPIEGA = 4.5; // secondi per leggere e sentire perche' la prova si rifa'

/** Dopo il quinto squat, o se ci si e' messi dal lato sbagliato. */
function chiudiProva(t) {
  const { lato, squat, girato } = prova;
  prova.squat = [];
  const esito = girato ? null : valuta(squat, lato, obiettivo.profondita);
  if (esito?.misure) {
    prove[lato] = { quando: Date.now(), profondita: obiettivo.profondita, misure: esito.misure };
    salvaProva(prove);
    prova.riuscita = completo = true;
    parla("Prova riuscita, da adesso ti giudico sui tuoi squat", ["provafatta"]);
    return;
  }
  const [testo, clip] = girato ? [METTITI[lato][0], METTITI[lato][1][0]] : MOTIVI[esito.motivo];
  ricalibra(0);
  sagoma.azzera();
  mostraEsito(`${testo}. Rifacciamo la prova`, true, SPIEGA);
  prova.zittoFino = t + SPIEGA;
  parla(`${testo}. Rifacciamo la prova`, [clip, "rifai"]);
}

const NOMI_LATO = { fronte: "Di fronte", profilo: "Di lato" };
function mostraProva(lato) {
  const altro = lato === "fronte" ? "profilo" : "fronte";
  $("pTesto").textContent = `${NOMI_LATO[lato]} l'app ti giudica sui tuoi squat.`;
  $("pLimiti").replaceChildren(...cambi(prove, lato, obiettivo.profondita).map(([nome, come]) => {
    const riga = el("div");
    riga.append(el("dt", maiuscola(nome)), el("dd", come));
    return riga;
  }));
  $("btnProvaAltro").hidden = Boolean(prove[altro]);
  $("btnProvaAltro").textContent = `Fai anche ${NOMI_LATO[altro].toLowerCase()}`;
  $("btnProvaAltro").onclick = () => { $("provaEsito").close(); avvia({ lato: altro }); };
  $("provaEsito").showModal();
}

/** La scheda in prima pagina: cosa si e' provato e quando. */
function mostraProve() {
  const fatti = Object.keys(NOMI_LATO).filter((l) => prove[l]);
  $("smDettagli").textContent = fatti.length ? `Attivi ${fatti.map((l) => NOMI_LATO[l].toLowerCase()).join(" e ")}` : `${QUANTI} squat di prova, se vuoi`;
  for (const b of document.querySelectorAll("[data-prova]")) {
    const fatta = prove[b.dataset.prova], giorno = fatta && new Date(fatta.quando).toLocaleDateString("it-IT", { day: "numeric", month: "long" });
    b.textContent = fatta ? "Rifai" : "Fai la prova";
    b.previousElementSibling.querySelector("small").textContent = !fatta ? (b.dataset.prova === "profilo" ? "Facoltativa" : "Da fare")
      : obiettivo.profondita === "parallelo" && fatta.profondita === "mezzo" ? "Fatta per il mezzo squat: per il parallelo rifalla" : `Fatta il ${giorno}`;
  }
  $("btnTogliProve").hidden = !fatti.length;
}

function stato(testo, tono) {
  if ($("stato").textContent !== testo) $("stato").textContent = testo;
  $("stato").dataset.tono = tono;
}

const AVVISI = {
  piedi: "Posizionati in modo che si vedano i piedi",
  persona: "Non ti vedo bene. Mettiti in piedi, con i piedi visibili",
  storto: "Raddrizza il telefono",
};
const FRASI_AVVISI = {
  piedi: ["Fammi vedere anche i piedi", ["piedi"]],
  persona: ["Non ti vedo bene, mettiti davanti al telefono", ["nonvedo"]],
  storto: ["Metti il telefono più dritto", ["storto"]],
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

/** Cosa vede il rilevatore, dal piu' sicuro, in frazioni dell'immagine. */
function rileva() {
  const w = video.videoWidth, h = video.videoHeight;
  return oggetti.detectForVideo(video, istante()).detections.map(({ boundingBox: b, categories: [c] }) =>
    ({ nome: c.categoryName, punteggio: c.score, x: b.originX / w, y: b.originY / h, w: b.width / w, h: b.height / h }))
    .sort((a, b) => b.punteggio - a.punteggio);
}
/** Sposta MediaPipe su un riquadro: un fotogramma nero fa dimenticare la posa di prima, il secondo mostra solo quello, se c'e'. */
function inquadra(p) {
  const w = video.videoWidth, h = video.videoHeight, tela = nero(w, h);
  guardaPosa(pose, tela);
  if (!p) return {};
  const x = Math.max(0, p.x - 0.03) * w, y = Math.max(0, p.y - 0.03) * h;
  const l = Math.min(w - x, (p.w + 0.06) * w), a = Math.min(h - y, (p.h + 0.06) * h);
  tela.getContext("2d").drawImage(video, x, y, l, a, x, y, l, a);
  return guardaPosa(pose, tela);
}

/** Chiede al rilevatore se la posa e' una persona; se sta seguendo altro, sposta la ricerca. */
function verifica(t, lm) {
  const trovati = rileva();
  if (!guardiano.controlla(t, lm, trovati)) return true;
  inquadra(trovati.find((o) => o.nome === "person"));
  return false;
}

const colori = (lm) => leggiColori(video, video.videoWidth, video.videoHeight, lm);
/** Cerca chi si stava allenando tra le altre persone inquadrate; se c'e' si riprende a seguire lui. lm: chi si segue adesso. */
function cerca(t, lm) {
  const seguito = riquadro(lm);
  const altre = rileva().filter((o) => o.nome === "person" && inComune(o, seguito) < 0.5).slice(0, 2);
  for (const p of altre) {
    const { lm2d, lm3d } = inquadra(p);
    if (!lm2d || !chi.somiglia(colori(lm2d), lm3d)) continue;
    chi.ritrovato(t);
    return true;
  }
  if (altre.length) inquadra(seguito);
  return false;
}

// ---------- Cambio di persona ----------
let nota = null; // { testo, clip, da }: scritta che per qualche secondo prende il posto dello stato
const DURATA_NOTA = 2.5;

/** Il corpo e' in un altro punto, o e' un altro: servono riferimenti nuovi, il conto riparte da reps. */
function ricalibra(reps) {
  motore.nuovaSerie();
  motore.repCount = reps;
  registro?.riparti(reps);
}
function ricomincia(t, reps, serie, testo, clip) {
  if (motore.repCount || reps || percorso.serie > 1) nota = { testo, clip, da: t }; // se non c'era niente da perdere non serve dirlo
  percorso = new Percorso(percorso.obiettivo);
  percorso.serie = serie;
  ricalibra(reps);
  motore.limiti = limiti();
  if (prova) prova.squat = [];
  sagoma.azzera();
  nascondiEsito();
}
function personaNuova(t) {
  chi.accogli(fatte.length ? { reps: motore.repCount, serie: percorso.serie, persona, fatte } : null);
  persona = ++persone;
  fatte = [];
  ricomincia(t, 0, 1, "Nuova persona, si riparte da zero", ["riparti"]);
}
/** Chi si allenava e' tornato prima che l'altro facesse uno squat: riprende da dov'era. */
function personaTornata(t) {
  const prima = chi.riprendi();
  ({ persona, fatte } = prima);
  ricomincia(t, prima.reps, prima.serie, `Eccoti, si riprende da ${prima.reps}`);
}

// ---------- Serie e recupero ----------
const FRASI_PERCORSO = {
  tre: ["Dai, ne mancano tre", "tre"],
  serie: ["Serie finita, adesso recupera", "recupera"],
  fine: ["Allenamento finito, ottimo lavoro!", "completo"],
};
// ---------- Esito della ripetizione ----------
const SUGGERIMENTI = { profondo: "Scendi di più", talloni: "Talloni a terra", ginocchia: "Ginocchia in fuori", schiena: "Schiena più dritta", testa: "Alza la testa", piano: "Scendi più piano" };
const DURATA_BENE = 1.1, DURATA_MALE = 1.7; // secondi: l'errore resta di piu' perche' c'e' da leggere
let esitoFino = 0, esitoTimer = 0;

/** Spunta verde, oppure X rossa con cosa correggere. Un consiglio che non e' un errore va sotto la spunta verde. */
function mostraEsito(consiglio, errore, dura = consiglio ? DURATA_MALE : DURATA_BENE) {
  const e = $("esito");
  nascondiEsito();
  e.dataset.esito = errore ? "male" : "bene";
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
  if (prova && clip[0] === "via") {
    if (performance.now() / 1000 > prova.zittoFino) parla("Ci siamo. Fai cinque squat, bene e con calma", ["via", "cinque"]);
    return;
  }
  if ((prova || registro) && /^n\d+$/.test(clip[0])) { // solo il numero: una correzione a meta' cambierebbe gli squat dopo
    mostraEsito(null, false);
    parla(`${motore.repCount}`, clip.slice(0, 1));
    return;
  }
  if (/^n\d+$/.test(clip[0])) {
    mostraEsito(SUGGERIMENTI[clip[1]], motore.feedbackTono === "errore");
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

/** Sceso abbastanza. I fotogrammi letti in ritardo (vedi sospesi) non suonano: ci si sarebbe gia' rialzati.
 *  Nella prova e nella raccolta tace: ci si fermerebbe li', e non si vedrebbe fin dove si scende davvero. */
function arrivato(t) {
  if (prova || registro) return;
  if (performance.now() / 1000 - t < 0.4) suonaProfondita();
}

function iniziaRecupero(t) {
  percorso.iniziaRecupero(t);
  sospesi.length = 0;
  scheletro.pulisci();
  stato("", "lavoro");
  mostraAvviso(null);
  $("recSerie").textContent = `Serie ${percorso.serie} di ${percorso.obiettivo.serie} fatta`;
  const stanco = stanchezza(fatte.filter((r) => r.serie === percorso.serie));
  mostraTesto($("recRitmo"), stanco ? `${descrivi(stanco)} Recupera bene.` : "");
}
function riparti() {
  percorso.riparti();
  motore.nuovaSerie();
  sagoma.azzera();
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
const sospesi = []; // fotogrammi da dare al motore appena si sa di chi sono
const ATTESA_MASSIMA = 5; // secondi
const recenti = []; // ultimo secondo e mezzo gia' dato al motore, per ricalibrare chi rientra senza farlo aspettare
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
  const inMovimento = motore.state === "DISCESA" || motore.state === "RISALITA";
  // Anche prima di sapere la vista, per giudicare chi parte subito, e gia' mentre ci si gira, per avere la linea pronta
  const daLeggere = motore.profilo || scheletro.profilo || guardiano.inAttesa;
  const ris = guardaPosa(pose, video, (maschera, lm) => (daLeggere ? sagoma.leggi(t, maschera, lm) : null));
  let { lm2d } = ris;
  const { lm3d, extra: dorso } = ris;
  if (lm2d && oggetti?.detectForVideo && guardiano.serveControllo(t, inMovimento) && !verifica(t, lm2d)) lm2d = null;

  let testo = "", tono = "avviso"; // senza una persona parla l'avviso, non lo stato
  const valida = guardiano.aggiorna(t, lm2d, Boolean(oggetti));
  // I fotogrammi visti prima della conferma servono comunque alla calibrazione
  if (valida || guardiano.inAttesa) {
    const aspect = video.videoWidth / video.videoHeight, novita = chi.aggiorna(t, lm2d, lm3d, aspect, () => colori(lm2d));
    if (chi.interrotto) sospesi.length = recenti.length = 0;
    if (novita === "nuova") personaNuova(t);
    else if (novita === "torna") personaTornata(t);
    else if (novita === "spostato") {
      ricalibra(motore.repCount);
      sospesi.unshift(...recenti.splice(0));
    }
    sospesi.push([t, lm3d, lm2d, aspect, dorso]);
    if (oggetti?.detectForVideo && (chi.estraneo || !inMovimento) && chi.daCercare(t) && cerca(t, lm2d)) {
      sospesi.length = 0;
      lm2d = null;
    }
  } else sospesi.length = 0;
  while (sospesi.length && t - sospesi[0][0] > ATTESA_MASSIMA) sospesi.shift();
  if (valida) {
    // Finche' non si sa se e' un'altra persona il conto aspetta: poi si rilegge tutto, di chi e' giusto
    if (!chi.altro) {
      for (const f of sospesi.splice(0)) {
        if (!["serie", "fine", "prova"].includes(evento)) {
          registro?.fotogramma(...f);
          motore.update(...f);
        }
        recenti.push(f);
      }
      while (recenti.length && t - recenti[0][0] > 1.5) recenti.shift();
      scheletro.aggiornaVista(t, motore);
      if (nota?.da === t && nota.clip && !motore.repCount) parla(nota.testo, nota.clip);
    }
    if (motore.state === "DISCESA" || motore.state === "RISALITA") { // durante il movimento resta l'ultimo giudizio
      testo = ultimo.testo;
      tono = ultimo.tono;
    } else {
      testo = prova && motore.state === "IDLE" && motore.profilo !== (prova.lato === "profilo") ? METTITI[prova.lato][0]
        : (prova || registro) && motore.feedbackText.startsWith("REP") ? `Squat ${motore.repCount}${prova ? ` di ${QUANTI}` : ""}`
        : prova && motore.feedbackText === PRONTO ? `Fai ${QUANTI} squat, con calma`
        : motore.feedbackText === PRONTO && !percorso.obiettivo.libero
        ? `Serie ${percorso.serie} di ${percorso.obiettivo.serie}, inizia pure`
        : MESSAGGI[motore.feedbackText] ?? frase(motore.feedbackText);
      tono = (prova || registro) && motore.feedbackTono === "errore" ? "ok" : motore.feedbackTono; // qui gli errori non si dicono
      ultimo = { testo, tono };
    }
  }
  if (nota && t - nota.da > DURATA_NOTA) nota = null;
  if (nota && valida) { testo = nota.testo; tono = "lavoro"; }
  const storto = guardiano.confermata ? motore.storto : Boolean(lm2d) && troppoStorto(lm2d, video.videoWidth / video.videoHeight);
  const manca = guardiano.manca(t, lm2d, valida, storto), daDire = annunci.aggiorna(t, manca);
  mostraAvviso(manca);
  if (daDire) parla(...FRASI_AVVISI[daDire]);
  scheletro.disegna(t, chi.estraneo ? null : lm2d, guardiano.confermata, motore.lato, sagoma); // niente finche' non e' sicuro che sia una persona
  stato(testo, tono);
  $("numero").textContent = motore.repCount;
  const cosa = evento;
  evento = null;
  if (cosa === "fine") completo = true;
  else if (cosa === "serie") iniziaRecupero(t);
  else if (cosa === "prova") chiudiProva(t);
}

let ultimo = { testo: "", tono: "lavoro" };
const PRONTO = "CALIBRATO! Inizia lo Squat";
const MESSAGGI = {
  "RESTA FERMO IN PIEDI (Calibrazione...)": "Mettiti in piedi e parti",
  [PRONTO]: "Inizia pure",
  "VISTA CAMBIATA: resta fermo un secondo": "Ti sei girato, continua pure",
  "Movimento troppo piccolo: non contato": "Troppo corto, non contato",
  "Piede alzato: non contato": "Piede alzato, non contato",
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
  mostraProve();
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
$("btnAvvia").onclick = () => avvia();
for (const b of document.querySelectorAll("[data-prova]")) b.onclick = () => avvia({ lato: b.dataset.prova });
$("btnTogliProve").onclick = () => {
  for (const lato of Object.keys(prove)) delete prove[lato];
  salvaProva(prove);
  mostraProve();
};
$("btnVeriMeno").onclick = () => cambiaVeri(-1);
$("btnVeriPiu").onclick = () => cambiaVeri(1);
$("btnVeri").onclick = () => { if (registro && !veri.salvato) $("riepilogo").close(); else confermaVeri(); };
$("btnChiudi").onclick = (e) => { if (registro && !veri.salvato) { e.preventDefault(); confermaVeri(); } };
$("riepilogo").oncancel = (e) => { if (registro && !veri.salvato) e.preventDefault(); }; // tasto Indietro premuto per sbaglio
$("riepilogo").onclose = () => { if (veri.cambiato && !registro) confermaVeri(); }; // numero corretto e poi "Chiudi": vale
$("btnFine").onclick = () => termina(completo);
$("btnRiparti").onclick = riparti;
$("btnCalib").onclick = () => { motore.resetCalibration(); registro?.riparti(motore.repCount); };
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
$("suono").checked = suonoAttivo();
$("suono").onchange = () => {
  const si = $("suono").checked;
  accendiSuono(si);
  if (!si) return;
  accendiVoce(true); // con "Muto" non si sentirebbe
  etichettaVoce();
  sblocca().then(suonaProfondita);
};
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
if (new URLSearchParams(location.search).has("raccolta")) {
  import("./raccolta.js").then((r) => r.monta((serie) => avvia({ serie }), () => obiettivo.profondita)).catch(console.error);
}
