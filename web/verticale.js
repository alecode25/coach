// La verticale vera, letta dalle righe della stanza: porte, finestre, mobili, rack. Dice di quanto e' storto il telefono
// meglio del corpo, perche' anche una persona ferma pende di qualche grado per conto suo.
const LATO = 240;         // pixel del lato lungo della foto: di piu' costa e non migliora
const ORLO = 24;          // salto di luce minimo di un orlo
const MINIMO = 14;        // righe di pixel: sotto, un pezzo di orlo non ha una direzione chiara
const STORTA = 1.3;       // pixel: un orlo che si scosta di piu' dalla sua retta e' curvo, e si divide
const LUNGO = 0.2;        // altezze della foto: da qui in su un segmento conta tutto
const CORPO = 3;          // gradi di cui sbaglia di solito chi legge la pendenza dal corpo
// Un telefono appoggiato guarda un po' in su o in giu', e le verticali si aprono a ventaglio: gradi per ogni altezza di foto verso il lato
const VENTAGLIO = 12;
const VERTICALI = 0.4;    // quanti dei segmenti quasi dritti sono verticali vere; gli altri pendono a caso
const SICURO = 1.8;       // gradi: con un'incertezza maggiore la stanza non risponde
const RAD = Math.PI / 180;

/** Orli quasi verticali seguiti riga per riga e divisi in tratti dritti: { x, y dal centro con y in su, gradi, lungo }. */
function segmenti(g, w, h, escluso) {
  const finiti = [];
  let vivi = [];
  for (let y = 1; y < h - 1; y++) {
    const salto = new Float32Array(w), trovati = [];
    for (let i = y * w + 1, x = 1; x < w - 1; x++, i++) {
      salto[x] = g[i - w + 1] - g[i - w - 1] + 2 * (g[i + 1] - g[i - 1]) + g[i + w + 1] - g[i + w - 1];
    }
    for (let x = 2; x < w - 2; x++) {
      const v = Math.abs(salto[x]), a = Math.abs(salto[x - 1]), b = Math.abs(salto[x + 1]);
      if (v < ORLO || v < a || v <= b || escluso(x, y)) continue;
      trovati.push({ x: x + (a - b) / (2 * (a - 2 * v + b)), segno: Math.sign(salto[x]) }); // punto esatto tra un pixel e l'altro
    }
    const restano = [];
    for (const o of vivi) {
      let vicino = null, distanza = 1.3;
      for (const p of trovati) {
        const d = Math.abs(p.x - o.x - o.pende * (y - o.y));
        if (!p.preso && p.segno === o.segno && d < distanza) { distanza = d; vicino = p; }
      }
      if (vicino) {
        vicino.preso = true;
        o.punti.push([vicino.x, y]);
        const [x0, y0] = o.punti[Math.max(0, o.punti.length - 8)];
        Object.assign(o, { x: vicino.x, y, pende: o.punti.length > 4 ? (vicino.x - x0) / (y - y0) : 0 });
      }
      (vicino || y - o.y < 2 ? restano : finiti).push(o);
    }
    for (const { x, segno, preso } of trovati) if (!preso) restano.push({ x, y, segno, pende: 0, punti: [[x, y]] });
    vivi = restano;
  }

  const tratti = [];
  const dividi = (p) => {
    if (p.length < MINIMO) return;
    const [x0, y0] = p[0], [x1, y1] = p.at(-1);
    let lontano = 0, dove = 0;
    p.forEach(([x, y], i) => {
      const d = Math.abs(x - x0 - ((x1 - x0) * (y - y0)) / (y1 - y0));
      if (d > lontano) { lontano = d; dove = i; }
    });
    if (lontano > STORTA) { dividi(p.slice(0, dove)); dividi(p.slice(dove)); return; }
    const mx = p.reduce((s, [x]) => s + x, 0) / p.length, my = p.reduce((s, [, y]) => s + y, 0) / p.length;
    let a = 0, b = 0;
    for (const [x, y] of p) { a += (x - mx) * (y - my); b += (y - my) ** 2; }
    tratti.push({ x: mx - w / 2, y: h / 2 - my, gradi: -Math.atan(a / b) / RAD, lungo: y1 - y0 + 1 });
  };
  for (const o of [...finiti, ...vivi]) dividi(o.punti);
  return tratti;
}

/** Gradi di cui pende una verticale nel punto dove sta la persona, o null se la stanza non ha righe abbastanza chiare.
 *  g: foto in grigio; lm: landmark immagine di chi sta in piedi; atteso: gradi letti dal corpo. */
export function verticale(g, w, h, lm, atteso) {
  const xs = lm.map((p) => p.x * w), ys = lm.map((p) => p.y * h);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const mx = 0.12 * (x1 - x0), my = 0.05 * (y1 - y0), ax = ((lm[23].x + lm[24].x) / 2) * w, ay = ((lm[23].y + lm[24].y) / 2) * h;
  // Fuori la persona, e tutto cio' che sta sotto le sue ginocchia: le assi del pavimento sembrano verticali viste di traverso
  const gx = (ax + (x0 + x1) / 2) / 2, gy = (ay + y1) / 2, pende = Math.tan(atteso * RAD);
  const tratti = segmenti(g, w, h, (x, y) => (x > x0 - mx && x < x1 + mx && y > y0 - my && y < y1 + my) || y > gy + pende * (x - gx));

  // Quanto e' probabile ogni coppia inclinazione-ventaglio: si parte dal corpo e ogni tratto sposta l'ago, piu' o meno secondo la lunghezza
  const prove = [], persona = ax - w / 2;
  for (let d = -12; d <= 12; d += 0.5) for (let k = -30; k <= 30; k += 3) {
    const centro = atteso + d - (k * persona) / h, p = Math.tan(centro * RAD), q = (k * RAD) / h;
    let voto = -((d / CORPO) ** 2 + (k / VENTAGLIO) ** 2) / 2;
    for (const { x, y, gradi, lungo } of tratti) {
      const u = (x - p * y) / (1 + q * y), scarto = gradi - centro - (k * u) / h, errore = Math.hypot(0.7, 14 / lungo);
      voto += Math.min(1, lungo / (LUNGO * h)) *
        Math.log((1 - VERTICALI) / 40 + (VERTICALI * Math.exp(-((scarto / errore) ** 2) / 2)) / (errore * Math.sqrt(2 * Math.PI)));
    }
    prove.push([d, voto]);
  }
  const top = Math.max(...prove.map(([, voto]) => voto)), pesi = prove.map(([d, voto]) => [d, Math.exp(voto - top)]);
  const tot = pesi.reduce((s, [, p]) => s + p, 0), media = pesi.reduce((s, [d, p]) => s + d * p, 0) / tot;
  const incerto = Math.sqrt(pesi.reduce((s, [d, p]) => s + p * (d - media) ** 2, 0) / tot);
  return incerto < SICURO ? atteso + media : null;
}

let tela = null;
/** Come verticale(), dal video. */
export function leggiVerticale(video, lm, atteso) {
  const { videoWidth: W, videoHeight: H } = video;
  if (!W || !H) return null;
  tela ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const s = Math.min(1, LATO / Math.max(W, H)), w = Math.round(W * s), h = Math.round(H * s);
  if (tela.canvas.width !== w || tela.canvas.height !== h) Object.assign(tela.canvas, { width: w, height: h });
  tela.imageSmoothingQuality = "high"; // senza, rimpicciolendo tanto gli orli diventano scalette
  tela.drawImage(video, 0, 0, w, h);
  const { data } = tela.getImageData(0, 0, w, h), g = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = (data[4 * i] * 77 + data[4 * i + 1] * 150 + data[4 * i + 2] * 29) >> 8;
  return verticale(g, w, h, lm, atteso);
}
