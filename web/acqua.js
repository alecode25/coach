// La scritta che fa lo squat: scendendo si allarga e finisce sotto il pelo dell'acqua.
const fermo = matchMedia("(prefers-reduced-motion: reduce)");

/** Asse "larghezza" del carattere: 0 = in piedi (stretto e alto), 1 = in basso (largo e basso). */
const asse = (k) => 50 + 100 * k;

export function animaTitolo(scena) {
  const acqua = scena.querySelector(".acqua");
  const parole = [...scena.querySelectorAll(".parola")];
  const PASSI = 8;
  let larghezze = [], w = 0, h = 0, visibile = true;
  let piena = 0;      // larghezza da riempire
  let kMin = 0;       // punto dell'asse usato in piedi (piu' largo dove manca altezza)
  let allunga = 1;    // stiramento verticale in piedi, per gli schermi stretti
  let maiuscola = 0.7, base = 0; // in em: altezza delle lettere, distanza della linea di base dal fondo
  let pavimento = 0, pelo = 0;

  const larga = (k) => {
    const i = Math.min(PASSI - 1, Math.floor(k * PASSI)), f = k * PASSI - i;
    return larghezze[i] * (1 - f) + larghezze[i + 1] * f;
  };
  const corpo = (k) => (100 * piena) / larga(k);

  // Larghezza della parola a corpo 100 per vari valori dell'asse: poi basta interpolare
  function misura() {
    const p = parole[0], stile = getComputedStyle(scena);
    p.style.fontSize = "100px";
    larghezze = Array.from({ length: PASSI + 1 }, (_, i) => {
      p.style.fontStretch = asse(i / PASSI) + "%";
      return p.offsetWidth;
    });
    const c = document.createElement("canvas").getContext("2d");
    c.font = '900 100px "Anybody"';
    const m = c.measureText("T"), coda = c.measureText("Q").actualBoundingBoxDescent / 100;
    maiuscola = m.actualBoundingBoxAscent / 100;
    base = (0.72 - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 100) / 2 + m.fontBoundingBoxDescent / 100;

    w = scena.clientWidth;
    h = scena.clientHeight;
    piena = w - 2 * parseFloat(stile.getPropertyValue("padding-left"));
    const massimo = h * 0.94; // lettere piu' coda della Q
    for (kMin = 0; kMin < 0.9 && corpo(kMin) * (maiuscola + coda) > massimo; kMin += 0.02);
    allunga = Math.min(1.7, Math.max(1, massimo / (corpo(kMin) * (maiuscola + coda))));
    pavimento = corpo(kMin) * allunga * coda + 2;
    const inPiedi = corpo(kMin) * allunga * maiuscola, inBasso = corpo(1) * maiuscola;
    pelo = h - pavimento - Math.max(inPiedi * 0.52, inBasso + 16);
  }

  function posa(k, t, onda) {
    const q = kMin + (1 - kMin) * k, dim = corpo(q), sy = 1 + (allunga - 1) * (1 - k);
    for (const p of parole) {
      p.style.fontStretch = asse(q).toFixed(1) + "%";
      p.style.fontSize = dim.toFixed(1) + "px";
      p.style.transform = `translateX(-50%) scaleY(${sy.toFixed(3)})`;
      p.style.bottom = (pavimento - base * dim * sy).toFixed(1) + "px"; // i piedi non si muovono
    }
    const punti = [];
    for (let n = 0; n <= 36; n++) {
      const x = n / 36;
      const y = pelo + onda * (Math.sin(x * 9 + t * 2.1) * 0.6 + Math.sin(x * 17 - t * 3.1) * 0.4);
      punti.push(`${(x * 100).toFixed(1)}% ${y.toFixed(1)}px`);
    }
    acqua.style.clipPath = `polygon(${punti.join(",")},100% 110%,0 110%)`;
  }

  // Ritmo di uno squat vero: discesa controllata, breve pausa in basso, spinta, pausa in piedi
  const liscia = (x) => x * x * (3 - 2 * x);
  function squat(t) {
    const c = t % 5;
    if (c < 1) return 0;
    if (c < 2.7) return liscia((c - 1) / 1.7);
    if (c < 3.1) return 1;
    if (c < 4.1) return 1 - liscia((c - 3.1) / 1);
    return 0;
  }

  let prima = 0, agitazione = 3;
  function giro(ms) {
    if (!visibile || fermo.matches) return;
    requestAnimationFrame(giro);
    const t = ms / 1000, k = squat(t);
    const mossa = Math.min(1, Math.abs(k - prima) * 45);
    prima = k;
    agitazione += (3 + 8 * mossa - agitazione) * (mossa > 0.3 ? 0.08 : 0.02);
    posa(k, t, agitazione);
  }
  const riparti = () => { misura(); if (fermo.matches) posa(0, 0, 3); };

  document.fonts.load('900 100px "Anybody"', "SQUAT").finally(() => {
    riparti();
    new ResizeObserver(() => {
      if (scena.clientWidth && (scena.clientWidth !== w || scena.clientHeight !== h)) riparti();
    }).observe(scena);
    new IntersectionObserver(([e]) => {
      const era = visibile;
      visibile = e.isIntersecting;
      if (visibile && !era) requestAnimationFrame(giro);
    }).observe(scena);
    requestAnimationFrame(giro);
  });
}

/** Il contatore dell'allenamento si schiaccia insieme a chi si allena. k: 0 in piedi, 1 in basso. */
export function schiaccia(el, k) {
  if (fermo.matches) k = 0;
  el.style.fontStretch = asse(k * 0.8).toFixed(0) + "%";
  el.style.transform = `scaleY(${(1 - 0.5 * k).toFixed(3)})`;
}
