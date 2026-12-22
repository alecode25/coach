"""Genera le clip vocali della webapp (web/voci/<voce>.mp3 + .json con gli intervalli).

Voci neurali Kokoro-82M (licenza Apache 2.0).
    pip install kokoro-onnx soundfile
    python genera_voci.py kokoro-v1.0.onnx voices-v1.0.bin sara ../web/voci
Modelli: https://github.com/thewh1teagle/kokoro-onnx/releases
"""
import json
import os
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

VOCI = {"sara": "if_sara", "nicola": "im_nicola"}
NUMERI = ("uno due tre quattro cinque sei sette otto nove dieci undici dodici tredici quattordici quindici "
          "sedici diciassette diciotto diciannove venti ventuno ventidue ventitré ventiquattro venticinque "
          "ventisei ventisette ventotto ventinove trenta trentuno trentadue trentatré trentaquattro "
          "trentacinque trentasei trentasette trentotto trentanove quaranta quarantuno quarantadue "
          "quarantatré quarantaquattro quarantacinque quarantasei quarantasette quarantotto quarantanove "
          "cinquanta").split()


def frasi(nome):
    f = {
        "prova": f"Ciao, sono {nome.capitalize()}. Alleniamoci insieme!",
        "posizione": "Mettiti in posizione.",
        "via": "Ci siamo. Inizia pure!",
        "perfetto1": "Perfetto!",
        "perfetto2": "Ottimo, continua così!",
        "perfetto3": "Molto bene!",
        "profondo": "Vai più in basso.",
        "talloni": "Tieni a terra i talloni.",
        "ginocchia": "Spingi le ginocchia in fuori.",
        "schiena": "Tieni il petto più alto.",
        "piccolo": "Movimento troppo corto, non lo conto.",
        "attiva": "Eccomi, ci sono!",
        "fine": "Ottimo lavoro!",
    }
    f.update({f"n{i}": n.capitalize() + "." for i, n in enumerate(NUMERI, 1)})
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


# Da sole le parole brevissime vengono impastate: ogni numero sta dentro una frase (testo, velocita')
RICETTE = [("E sono {}.", 1.1), ("Siamo a {}.", 1.1), ("E sono {}!", 0.95), ("Siamo a {}!", 0.95),
           ("Siamo a quota {}.", 1.1), ("Arriviamo a {}.", 1.1), ("Siamo al numero {}.", 1.1)]
# Ricetta scelta per ogni numero (0 se assente), verificata trascrivendo le clip
SCELTE = {"sara": {1: 1}, "nicola": {1: 1}}


def numero(k, nome, parola, ricetta):
    testo, velocita = RICETTE[ricetta]
    x, sr = k.create(testo.format(parola), voice=VOCI[nome], speed=velocita, lang="it")
    return rifila(np.asarray(x, dtype=np.float32), sr), sr


def main():
    modello, voci, nome, uscita = sys.argv[1:5]
    k = Kokoro(modello, voci)
    pezzi, indice, t = [], {}, 0.0
    for chiave, testo in frasi(nome).items():
        if chiave[1:].isdigit():
            i = int(chiave[1:])
            x, sr = numero(k, nome, NUMERI[i - 1], SCELTE[nome].get(i, 0))
        else:
            x, sr = k.create(testo, voice=VOCI[nome], speed=1.05, lang="it")
            x = rifila(np.asarray(x, dtype=np.float32), sr)
        pausa = np.zeros(int(0.3 * sr), dtype=np.float32)
        indice[chiave] = [round(t + 0.3, 3), round(len(x) / sr, 3)]
        pezzi += [pausa, x]
        t += (len(pausa) + len(x)) / sr
    os.makedirs(uscita, exist_ok=True)
    sf.write(f"{uscita}/{nome}.mp3", np.concatenate(pezzi + [pausa]), sr, format="MP3",
             subtype="MPEG_LAYER_III", bitrate_mode="CONSTANT", compression_level=0.75)
    with open(f"{uscita}/{nome}.json", "w", encoding="utf-8") as f:
        json.dump(indice, f)
    print(nome, f"{t:.0f}s", os.path.getsize(f"{uscita}/{nome}.mp3") // 1024, "KB")


if __name__ == "__main__":
    main()
