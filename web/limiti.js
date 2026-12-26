// I limiti oltre i quali si segna un errore: uguali per tutti, oppure su misura dopo gli squat di prova (prova.js).
// Logica pura, senza dipendenze dalla pagina.

// Quanto scendere: gradi al ginocchio, oppure altezza delle anche sopra le ginocchia (metri).
// Di profilo MediaPipe legge le gambe piu' dritte del vero, di fronte l'angolo viene dal bacino: con questi gradi si arriva alla stessa altezza.
// Nei video veri di una persona il bacino e' sceso, dai due lati, del 22% della gamba (mezzo) e del 28% (parallelo). Provvisorie
export const PROFONDITA = {
  mezzo: { fronte: [103, 0.07], profilo: [110, 0.07] },
  parallelo: { fronte: [93, 0.04], profilo: [100, 0.07] }, // cosce quasi parallele a terra
};

/** Per ogni misura:
 *  limite: fin qui va bene, per tutti.
 *  rumore: di quanto puo' cambiare la stessa ripetizione se la si rivede con altri fotogrammi. Tra il limite e il limite piu' il rumore non si
 *    giudica: ne' errore ne' "perfetto". Misurato sui quattro video veri (al massimo 5 gradi il ginocchio, 5 la schiena, 14 ma di solito 3-6
 *    la testa, 0.03 le ginocchia, 0.048 il ginocchio sulla punta, 0.011 i talloni di fronte); per la curva della schiena non misurato.
 *  largo: di quanto al massimo la prova puo' spostare il limite verso l'errore. E' il limite di sicurezza: oltre, la prova si rifa'.
 *  stretto: di quanto lo puo' rendere piu' severo; se manca, quanto il rumore. Cosi' non si segna mai un errore che prima della prova non c'era.
 *  verso: 1 se peggiora salendo, -1 se peggiora scendendo.
 *  Tutto provvisorio finche' non si provano 4 o 5 persone: vedi "Raccolta dati" nel README. */
export const MISURE = {
  // Gradi del ginocchio nel punto piu' basso. Il limite sta in PROFONDITA; niente zona incerta, perche' vale il suono: se suona va bene
  angolo: { rumore: 5, largo: 10, verso: 1 },
  // Gradi oltre l'inclinazione massima, stimata da femore e tibia
  schiena: { limite: 8, rumore: 4, largo: 4, verso: 1 },
  // Distanza tra le ginocchia rispetto a quella in piedi, di fronte
  valgo: { limite: 0.82, rumore: 0.04, largo: 0.04, verso: -1 },
  // Ginocchio rispetto alla punta del piede, di fronte, in lunghezze della gamba: negativo = verso l'interno.
  // Dai video e dagli allenamenti veri: squat giusti fino a -0.126, uno a -0.159 dopo una calibrazione al buio; ginocchio che cede da -0.19 in giu'
  ginocchio: { limite: -0.13, rumore: 0.04, largo: 0.02, stretto: 0, verso: -1 },
  // Metri di cui il tallone e' su rispetto a quando si sta in piedi, tenuto per almeno un terzo del tempo passato in basso. Di fronte la misura e'
  // grossolana: nei video veri, con i talloni a terra, arriva a 0.04 con la luce e a 0.06 con poca luce. Nessun video di talloni alzati davvero
  tallone: { limite: 0.06, rumore: 0.01, largo: 0.02, verso: 1 },
  // Schiena curva: sporgenza media del contorno (sagoma.js), in lunghezze del busto. Dai video veri: dritta fino a 0.006, curva da 0.019
  sporgenza: { limite: 0.013, rumore: 0.003, largo: 0.003, verso: 1 },
  // Testa e collo piegati in avanti rispetto al busto, in piu' di quando si sta in piedi. Chi guarda avanti scende sotto zero
  collo: { limite: 15, rumore: 5, largo: 5, verso: 1 },
};
const VISTE = ["fronte", "profilo"];

/** Dove finisce "va bene" e dove comincia l'errore. */
const coppia = (limite, { rumore, verso }) => [limite, limite + verso * rumore];

/** Il limite di una persona: il suo valore piu' un margine, che cresce se i suoi squat sono irregolari, ma mai oltre quelli di sicurezza. */
function suo({ valore, scarto }, limite, { rumore, largo, stretto = rumore, verso }) {
  const meta = verso * valore + Math.max(rumore, 2 * scarto), base = verso * limite;
  return verso * Math.min(base + largo, Math.max(base - stretto, meta));
}

/** Limiti per il motore: { fronte, profilo }, ognuno con angolo e altezza (profondita') e, per le altre misure, [va bene fin qui, errore da qui].
 *  prova: risultato degli squat di prova, { fronte?: { profondita, misure }, profilo? }. Senza, i limiti uguali per tutti. */
export function limitiPer(profondita, prova = {}) {
  return Object.fromEntries(VISTE.map((vista) => {
    const [angolo, altezza] = PROFONDITA[profondita][vista], { misure = {}, profondita: provata } = prova[vista] ?? {};
    const limiti = { angolo, altezza };
    // Chi ha provato il mezzo squat non ha mostrato fin dove arriva: il parallelo resta quello di tutti.
    // E la prova non puo' chiedere di scendere di piu': quanto scendere lo sceglie chi si allena
    if (misure.angolo && (provata === profondita || provata === "parallelo")) limiti.angolo = suo(misure.angolo, angolo, { ...MISURE.angolo, stretto: 0 });
    for (const [nome, m] of Object.entries(MISURE)) {
      if (nome !== "angolo") limiti[nome] = coppia(misure[nome] ? suo(misure[nome], m.limite, m) : m.limite, m);
    }
    return [vista, limiti];
  }));
}

/** "bene", "incerto" o "errore"; null se non misurato. */
export function giudica(nome, valore, limiti) {
  if (valore === null) return null;
  const { verso } = MISURE[nome], [bene, errore] = limiti[nome];
  return verso * valore <= verso * bene ? "bene" : verso * valore > verso * errore ? "errore" : "incerto";
}

/** Vero se un valore e' oltre il limite di sicurezza: li' la prova non arriva, chiunque la faccia. */
export function oltreSicurezza(nome, valore, vista, profondita) {
  const { verso, largo, limite = PROFONDITA[profondita][vista][0] } = MISURE[nome];
  return verso * valore > verso * limite + largo;
}
