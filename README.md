# Squat Coach

Coach per lo squat con webcam: riconosce la posa con MediaPipe, conta le ripetizioni,
valuta l'esecuzione (profondità, ginocchia, schiena, talloni) e dà un feedback vocale.

## Webapp

Cartella `web/`: gira tutta nel browser, si installa su telefono e computer (PWA) e, dopo il primo
allenamento, funziona anche offline. Vercel la pubblica a ogni push. In locale:

```
python -m http.server 8000 -d web    # poi apri http://localhost:8000
```

La fotocamera richiede `https` oppure `localhost`. In alternativa alle voci
registrate si può usare quella del dispositivo.

Voci (clip generate con `strumenti/genera_voci.py`, tagliate e normalizzate nel volume):

- Serena: [Piper it_IT-serena-high](https://huggingface.co/rhasspy/piper-voices/tree/main/it/it_IT/serena/high), CC BY 4.0
- Giovanni: [Kyutai Pocket TTS](https://huggingface.co/kyutai/pocket-tts), CC BY 4.0, voce da Mozilla Common Voice

## Versione desktop (Python)

```
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python avvia_squat.py            # --preciso: modello più accurato, --muto: senza voce
```

Tasti: `C` ricalibra · `M` voce on/off · `Q` esci.
La voce usa il comando `say` di macOS.
