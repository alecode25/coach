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
Per ora è solo una misura e non cambia il giudizio. Di fronte il modello non viene usato.

L'esito "Schiena curva" viene invece dal contorno della sagoma di MediaPipe (`web/sagoma.js`), sempre solo di profilo:
quanto la schiena sporge in media oltre la retta tra spalle e vita (`sporgenza_schiena` nel CSV, `SOGLIA_SPORGENZA` in `web/engine.js`).
La soglia viene dai video di due persone, una sola delle quali con la schiena curva: è provvisoria. Zaini e maglie molto larghe possono falsarla.

Sempre di profilo si controlla la testa: se per almeno un terzo della ripetizione è piegata in avanti oltre 15 gradi rispetto a quando si sta in piedi,
l'esito è "Testa troppo bassa" (`testa_in_avanti_deg` nel CSV, `SOGLIA_COLLO_DEG` in `web/engine.js`).
Una ripetizione conta solo se scende anche il bacino: alzare un piede o un ginocchio non vale, né di profilo né di fronte.

Di fronte la profondità si legge da quanto scende il bacino, perché MediaPipe da davanti può sbagliare l'angolo del ginocchio di oltre 50 gradi.
Le ginocchia si giudicano una per una rispetto alla punta del piede. La soglia viene da pochi video di due persone: è provvisoria.

Dopo un nuovo training del modello della schiena:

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
