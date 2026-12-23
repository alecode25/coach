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

Prima di contare, l'app controlla che la posa sia di una persona intera e non di un animale o di un mobile:
punti del corpo ben visibili (`web/persona.js`) e conferma del rilevatore di oggetti EfficientDet-Lite0.
I modelli (circa 32 MB) si scaricano all'apertura della pagina, una volta sola, tranne con il risparmio dati attivo.

Di profilo un secondo modello (YOLOv8n-pose, 4 punti da testa a bacino, `web/schiena.js`) segue la curva della schiena:
sul video si vedono solo la schiena e la gamba fino al piede (`web/scheletro.js`), e l'app salva nel CSV `curvatura_schiena_deg`, cioè quanti gradi si è piegata rispetto a quando si sta in piedi.
Per ora è solo una misura e non cambia il giudizio. Di fronte il modello non viene usato. Dopo un nuovo training:

```
yolo export model=best.pt format=onnx imgsz=416 opset=17
```

Copiare il file in `web/modelli/` con un numero nuovo (`schiena-2.onnx`) e aggiornare `MODELLO` in `web/schiena.js`.

L'allenamento può essere a serie (ripetizioni e recupero a scelta, `web/obiettivo.js`) o libero, con profondità
"mezzo squat" o "parallelo". Se gli errori sono più d'uno la voce dice solo il più importante; nel CSV restano tutti.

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
