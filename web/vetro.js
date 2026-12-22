// Vetro liquido: sfondo sfocato e, sui browser Chromium, bordi che rifrangono come una lente.
// Safari non applica i filtri SVG allo sfondo: li' resta il vetro sfocato definito nel CSS.
const NS = "http://www.w3.org/2000/svg";
const rifrange = Boolean(navigator.userAgentData?.brands?.some((b) => b.brand === "Chromium"));
let defs = null, contatore = 0;

/** Mappa di spostamento: rosso = asse x, verde = asse y, 128 = fermo. Solo il bordo devia la luce. */
function mappa(w, h, raggio, bordo) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d"), img = ctx.createImageData(w, h);
  const r = Math.min(raggio, w / 2, h / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const mx = Math.max(qx, 0), my = Math.max(qy, 0), l = Math.hypot(mx, my);
      const dentro = r - l - Math.min(Math.max(qx, qy), 0); // distanza dal bordo
      const m = Math.max(0, 1 - Math.max(dentro, 0) / bordo) ** 2;
      let nx = 0, ny = 0; // direzione verso l'esterno
      if (l > 0) { nx = (mx / l) * Math.sign(px); ny = (my / l) * Math.sign(py); }
      else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const i = (y * w + x) * 4;
      img.data[i] = 128 - nx * m * 127;
      img.data[i + 1] = 128 - ny * m * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

const nodo = (nome, attributi) => {
  const e = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attributi)) e.setAttribute(k, v);
  return e;
};

function applica(el) {
  if (!defs) {
    defs = nodo("svg", { width: 0, height: 0, "aria-hidden": "true", style: "position:absolute" });
    document.body.append(defs);
  }
  const id = `vetro-${++contatore}`;
  const filtro = nodo("filter", { id, primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" });
  const immagine = nodo("feImage", { x: 0, y: 0, result: "m", preserveAspectRatio: "none" });
  filtro.append(immagine, nodo("feDisplacementMap",
    { in: "SourceGraphic", in2: "m", scale: 46, xChannelSelector: "R", yChannelSelector: "G" }));
  defs.append(filtro);
  let ultima = "";
  new ResizeObserver(() => {
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!w || !h || ultima === `${w}x${h}`) return;
    ultima = `${w}x${h}`;
    for (const n of [filtro, immagine]) { n.setAttribute("width", w); n.setAttribute("height", h); }
    filtro.setAttribute("filterUnits", "userSpaceOnUse");
    filtro.setAttribute("x", 0); filtro.setAttribute("y", 0);
    immagine.setAttribute("href", mappa(w, h, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, Math.min(22, h / 2)));
    el.style.backdropFilter = `url(#${id}) blur(3px) saturate(1.6)`;
  }).observe(el);
}

export function attivaVetro() {
  if (rifrange) document.querySelectorAll(".vetro").forEach(applica);
}
