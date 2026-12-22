// Figura animata della schermata iniziale: uno squat di profilo con bilanciere.
export function anima(svg) {
  const el = (id) => svg.querySelector(id);
  const COSCIA = 84, TIBIA = 80, BUSTO = 98;
  const caviglia = [150, 330];
  const rad = (g) => (g * Math.PI) / 180;
  const punti = (...p) => p.map((q) => q.map((n) => n.toFixed(1)).join(",")).join(" ");

  function posa(k) { // k: 0 in piedi, 1 in basso
    const aT = rad(3 + 29 * k), aC = rad(3 + 90 * k), aB = rad(4 + 34 * k);
    const gin = [caviglia[0] + TIBIA * Math.sin(aT), caviglia[1] - TIBIA * Math.cos(aT)];
    const anca = [gin[0] - COSCIA * Math.sin(aC), gin[1] - COSCIA * Math.cos(aC)];
    const spalla = [anca[0] + BUSTO * Math.sin(aB), anca[1] - BUSTO * Math.cos(aB)];
    const testa = [spalla[0] + 14 + 6 * k, spalla[1] - 36];
    el("#gamba").setAttribute("points", punti(caviglia, gin, anca));
    el("#busto").setAttribute("points", punti(anca, spalla));
    el("#testa").setAttribute("cx", testa[0]);
    el("#testa").setAttribute("cy", testa[1]);
    el("#disco").setAttribute("transform", `translate(${spalla[0] - 8} ${spalla[1] + 2})`);
  }

  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { posa(1); return; }
  const giro = (ms) => {
    requestAnimationFrame(giro);
    if (!svg.checkVisibility || svg.checkVisibility()) posa((1 - Math.cos((ms / 3400) * 2 * Math.PI)) / 2);
  };
  posa(0);
  requestAnimationFrame(giro);
}
