# Squat Coach

Coach per lo squat con webcam: riconosce la posa con MediaPipe, conta le ripetizioni,
valuta l'esecuzione (profondità, ginocchia, schiena, talloni) e dà un feedback vocale.

## Uso

```
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python avvia_squat.py            # --preciso: modello più accurato, --muto: senza voce
```

Tasti: `C` ricalibra · `M` voce on/off · `Q` esci.
La voce usa il comando `say` di macOS.
