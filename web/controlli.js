// Cosa l'app ha controllato davvero. Da ogni lato se ne vede solo una parte: "perfetto" vale per quella, il resto lo dice il riepilogo.
export const PERFETTO = "SQUAT PERFETTO";
export const SENZA_ERRORI = "NESSUN ERRORE"; // niente errori, ma qualcosa che da quel lato si controlla non si e' visto
export const pulita = (r) => r.esito === PERFETTO || r.esito === SENZA_ERRORI;

/** Errore -> nome del controllo che lo trova. */
export const CONTROLLI = {
  "POCO PROFONDO": "profondità",
  "SCHIENA TROPPO INCLINATA": "inclinazione della schiena",
  "GINOCCHIA IN DENTRO": "ginocchia",
  "TALLONI SOLLEVATI": "talloni",
  "SCHIENA CURVA": "curva della schiena",
  "TESTA TROPPO BASSA": "testa",
};
const TUTTI = Object.values(CONTROLLI);
/** Cosa si puo' controllare da ogni lato. */
export const VISIBILI = {
  fronte: ["profondità", "inclinazione della schiena", "ginocchia", "talloni"],
  profilo: ["profondità", "inclinazione della schiena", "curva della schiena", "testa"],
};
const LATO = { fronte: "di fronte", profilo: "di lato" };
const COME = { fronte: "Di fronte scendi con calma, non girarti e tieni i piedi ben visibili.", profilo: "Di lato scendi con calma, tieni tutto il corpo nell'inquadratura e metti una maglia aderente." };

/** Riepilogo di un allenamento: { si, inParte, no, consigli }, testi gia' pronti. "In parte": da quel lato non sempre si e' visto. */
export function riassumi(reps) {
  const si = [], inParte = [], no = [], persi = new Set();
  for (const nome of TUTTI) {
    let viste = 0, possibili = 0;
    for (const r of reps) {
      const vista = r.controllati.split(" + ").includes(nome);
      if (!vista && !VISIBILI[r.vista].includes(nome)) continue;
      possibili++;
      if (vista) viste++;
      else persi.add(r.vista);
    }
    if (!viste) no.push(nome);
    else if (viste === possibili) si.push(nome);
    else inParte.push(`${nome} (${viste} su ${possibili})`);
  }
  const consigli = [...persi].map((v) => COME[v]);
  for (const v of Object.keys(LATO)) {
    if (reps.some((r) => r.vista === v)) continue;
    const mancano = no.filter((nome) => VISIBILI[v].includes(nome));
    if (mancano.length) consigli.push(`Fai una serie anche ${LATO[v]}: solo da lì si vedono ${mancano.join(" e ")}.`);
  }
  return { si, inParte, no, consigli };
}
