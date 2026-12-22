# Squat Coach

Coach per lo squat con webcam: riconosce la posa con MediaPipe, conta le ripetizioni,
valuta l'esecuzione (profondità, ginocchia, schiena, talloni) e dà un feedback vocale.

## Webapp

Cartella `web/`: gira tutta nel browser, si installa su telefono e computer (PWA) e, dopo il primo
allenamento, funziona anche offline. Vercel la pubblica a ogni push. In locale:

```
python -m http.server 8000 -d web    # poi apri http://localhost:8000
```

La fotocamera richiede `https` oppure `localhost`. Le voci Sara e Nicola sono clip generate con Kokoro-82M
(Apache 2.0) da `strumenti/genera_voci.py`; in alternativa si usa la voce del dispositivo.

## Versione desktop (Python)

```
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python avvia_squat.py            # --preciso: modello più accurato, --muto: senza voce
```

Tasti: `C` ricalibra · `M` voce on/off · `Q` esci.
La voce usa il comando `say` di macOS.
