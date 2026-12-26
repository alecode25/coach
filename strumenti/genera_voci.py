"""Genera le clip vocali della webapp (web/voci/<voce>.mp3 + .json con gli intervalli).

Serena:   Piper it_IT-serena-high (CC BY 4.0)    pip install piper-tts soundfile
Giovanni: Kyutai Pocket TTS italiano (CC BY 4.0) pip install pocket-tts soundfile

    python genera_voci.py serena it_IT-serena-high.onnx ../web/voci
    python genera_voci.py giovanni italian_24l ../web/voci

Con "guida" in fondo genera <voce>-guida.mp3/.json: le frasi su serie, recupero e inquadratura,
separate per poterle rifare senza toccare numeri e correzioni. Con "correzioni" genera <voce>-correzioni:
le correzioni aggiunte dopo le prime. Con "ritmo" genera <voce>-ritmo, con "prova" le frasi degli squat di prova.
Modello di Serena: https://huggingface.co/rhasspy/piper-voices/tree/main/it/it_IT/serena/high
"""
import json
import os
import sys

import numpy as np
import soundfile as sf

NUMERI = ("uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici "
          "sedici diciassette diciotto diciannove venti ventuno ventidue ventitré ventiquattro venticinque "
          "ventisei ventisette ventotto ventinove trenta trentuno trentadue trentatré trentaquattro "
          "trentacinque trentasei trentasette trentotto trentanove quaranta quarantuno quarantadue "
          "quarantatré quarantaquattro quarantacinque quarantasei quarantasette quarantotto quarantanove "
          "cinquanta").split()


# Le parole brevissime dette da sole escono impastate: si usano frasi intere.
# Alternative provate in ordine: SCELTE indica quale usare quando la prima non e' chiara.
FRASI = {
    "prova": ["Ciao, sono {nome}. Alleniamoci insieme!"],
    "posizione": ["Mettiti in posizione."],
    "via": ["Ci siamo, inizia pure!"],
    "perfetto1": ["Perfetto!", "Perfetto, così!"],
    "perfetto2": ["Ottimo, continua così!"],
    "perfetto3": ["Molto bene!", "Molto bene, continua!"],
    "profondo": ["Devi scendere di più.", "Prova a scendere di più.", "Vai più in basso."],
    "talloni": ["Tieni i talloni a terra.", "Tieni a terra i talloni.", "Non alzare i talloni."],
    "ginocchia": ["Spingi le ginocchia in fuori.", "Porta le ginocchia verso l'esterno.", "Tieni le ginocchia più larghe."],
    "schiena": ["Tieni il petto più alto.", "Tieni la schiena più dritta."],
    "piccolo": ["Movimento troppo corto, non lo conto."],
    "attiva": ["Eccomi, ci sono!"],
    "fine": ["Ottimo lavoro!"],
}
GUIDA = {
    "nonvedo": ["Non ti vedo bene, mettiti davanti al telefono.", "Non riesco a vederti bene."],
    "piedi": ["Fammi vedere anche i piedi.", "Devo vedere anche i tuoi piedi."],
    "tre": ["Dai, ne mancano tre!", "Forza, ancora tre!"],
    "recupera": ["Serie finita, adesso recupera.", "Hai finito la serie, adesso recupera."],
    "dieci": ["Dieci secondi e si riparte.", "Tra dieci secondi si riparte."],
    "riparti": ["Si riparte, nuova serie!", "Ripartiamo con la nuova serie!"],
    "completo": ["Allenamento finito, ottimo lavoro!", "Hai finito l'allenamento, ottimo lavoro!"],
}
CORREZIONI = {
    "testa": ["Tieni la testa in linea con la schiena.", "Non piegare il collo, guarda avanti."],
    "storto": ["Metti il telefono più dritto.", "Il telefono è storto, mettilo dritto."],
}
RITMO = {
    "piano": ["Scendi più piano.", "Prova a scendere più piano.", "Rallenta quando scendi."],
}
PROVA = {
    "difronte": ["Mettiti di fronte al telefono.", "Mettiti davanti al telefono, di fronte."],
    "dilato": ["Mettiti di lato rispetto al telefono.", "Girati di lato, di profilo."],
    "cinque": ["Fai cinque squat, bene e con calma.", "Adesso fai cinque squat, con calma."],
    "provafatta": ["Prova riuscita, da adesso ti giudico sui tuoi squat!", "Prova riuscita, ottimo lavoro!"],
    "diversi": ["I tuoi squat sono troppo diversi tra loro.", "Gli squat erano troppo diversi tra loro."],
    "rifai": ["Rifacciamo la prova.", "Adesso rifacciamo la prova."],
}
GRUPPI = {"guida": GUIDA, "correzioni": CORREZIONI, "ritmo": RITMO, "prova": PROVA}
NUMERO = ["Siamo a {n}.", "E sono {n}.", "Siamo a quota {n}.", "Siamo arrivati a {n}."]
SCELTE = {
    "serena": {"ginocchia": 1, "talloni": 1, "n2": 1, "n6": 1, "n8": 1, "n13": 1, "n16": 1, "n19": 1, "n34": 1, "piano": 1},
    "giovanni": {"profondo": 1, "talloni": 1, "ginocchia": 1, "n8": 1, "n11": 2, "n16": 1, "n20": 1, "recupera": 1, "piano": 1, "rifai": 1},
}


def frasi():
    f = dict(FRASI)
    f.update({f"n{i}": [m.format(n=n) for m in NUMERO] for i, n in enumerate(NUMERI, 1)})
    return f


def rifila(x, sr):
    """Toglie il silenzio ai bordi e porta tutte le clip allo stesso volume."""
    forte = np.flatnonzero(np.abs(x) > 0.02 * np.abs(x).max())
    x = x[max(forte[0] - int(0.03 * sr), 0):forte[-1] + int(0.08 * sr)].copy()
    n = int(0.01 * sr)
    x[:n] *= np.linspace(0, 1, n)
    x[-n:] *= np.linspace(1, 0, n)
    voce = x[np.abs(x) > 0.05 * np.abs(x).max()]
    x *= 0.16 / np.sqrt(np.mean(voce ** 2))
    return np.tanh(x * 1.1) / 1.1


def motore(nome, modello):
    """Restituisce una funzione testo -> (campioni, frequenza)."""
    if nome == "serena":
        from piper import PiperVoice
        v = PiperVoice.load(modello)

        def parla(testo):
            pezzi = list(v.synthesize(testo))
            return np.concatenate([p.audio_float_array for p in pezzi]), pezzi[0].sample_rate
    else:
        import torch
        from pocket_tts import TTSModel
        m = TTSModel.load_model(config=modello) if modello.endswith(".yaml") else TTSModel.load_model(language=modello)
        stato = m.get_state_for_audio_prompt("giovanni")

        def parla(testo):
            torch.manual_seed(1)  # stesso risultato a ogni esecuzione
            return m.generate_audio(stato, testo).numpy().squeeze(), m.sample_rate

    def clip(testo):
        x, sr = parla(testo.replace("{nome}", nome.capitalize()))
        return rifila(np.asarray(x, dtype=np.float32), sr), sr
    return clip


def main():
    nome, modello, uscita = sys.argv[1:4]
    gruppo = sys.argv[4] if len(sys.argv) > 4 else ""
    clip = motore(nome, modello)
    base = f"{uscita}/{nome}" + (f"-{gruppo}" if gruppo else "")
    pezzi, indice, t = [], {}, 0.0
    for chiave, testi in (GRUPPI[gruppo] if gruppo else frasi()).items():
        x, sr = clip(testi[SCELTE[nome].get(chiave, 0)])
        pausa = np.zeros(int(0.3 * sr), dtype=np.float32)
        indice[chiave] = [round(t + len(pausa) / sr, 3), round(len(x) / sr, 3)]
        pezzi += [pausa, x]
        t += (len(pausa) + len(x)) / sr
    os.makedirs(uscita, exist_ok=True)
    sf.write(f"{base}.mp3", np.concatenate(pezzi + [pausa]), sr, format="MP3",
             subtype="MPEG_LAYER_III", bitrate_mode="CONSTANT", compression_level=0.75)
    with open(f"{base}.json", "w", encoding="utf-8") as f:
        json.dump(indice, f)
    print(nome, f"{t:.0f}s", os.path.getsize(f"{base}.mp3") // 1024, "KB")


if __name__ == "__main__":
    main()
