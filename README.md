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
I modelli (circa 16 MB) si scaricano all'apertura della pagina, una volta sola, tranne con il risparmio dati attivo.

Il conto è di una persona sola. Durante la calibrazione l'app legge i colori di busto, cosce e stinchi (`web/identita.js`) e poi li ricontrolla
quando si sta in piedi. Chi esce e rientra continua da dov'era; se un altro si ferma davanti per 2 secondi si riparte da zero, dalla prima serie.
Finché il nuovo non ha fatto uno squat, se torna chi c'era prima il conto riprende. Chi passa e basta non cambia niente.
Il volto non viene guardato e i colori non vengono salvati: nel CSV c'è solo un numero (`persona`: 1, 2…), che ricomincia a ogni allenamento.
Due persone vestite uguali non si distinguono, chi rientra senza felpa può sembrare un altro, e se intanto cambia la luce o si sposta il telefono il conto non si azzera.
La soglia viene da 3 persone vere e 2 personaggi 3D: è provvisoria.

Di profilo sul video si vedono solo la schiena e la gamba fino al piede (`web/scheletro.js`), di fronte lo scheletro intero.
La linea della schiena segue il contorno della sagoma che MediaPipe calcola insieme alla posa (`web/sagoma.js`), letto circa 10 volte al secondo e solo di profilo.
Con le braccia lungo i fianchi segue il braccio, se copre la schiena.

Dallo stesso contorno viene l'esito "Schiena curva":
quanto la schiena sporge in media oltre la retta tra spalle e vita (`sporgenza_schiena` nel CSV).
La soglia viene dai video di due persone, una sola delle quali con la schiena curva: è provvisoria.
Anche una maglia larga sporge così, ma è lontana dal busto già in piedi: "Schiena curva" vale solo se scendendo il contorno si allontana dal busto
(`spessore_schiena` nel CSV, `SPESSORE_CRESCE` e `SPESSORE_MASSIMO` in `web/engine.js`). Se non si allontana, o si allontana troppo, la schiena non viene
giudicata; lo stesso con uno zaino, che nel contorno fa un gradino. Per farla controllare serve una maglia aderente.
Una maglia appena larga può ancora ingannare: nelle ultime prove con personaggi 3D è successo in 1 ripetizione dritta su 38 (prima 22).

Sempre di profilo si controlla la testa: se per almeno un terzo della ripetizione è piegata in avanti oltre 15 gradi rispetto a quando si sta in piedi,
l'esito è "Testa troppo bassa" (`testa_in_avanti_deg` nel CSV).
Una ripetizione conta solo se scende anche il bacino: alzare un piede o un ginocchio non vale, né di profilo né di fronte.

Di fronte la profondità si legge da quanto scende il bacino, perché MediaPipe da davanti può sbagliare l'angolo del ginocchio di oltre 50 gradi.
Di profilo invece le legge fino a 10 gradi più dritte del vero. Perciò le soglie di profondità sono diverse, 103 e 93 gradi di fronte, 110 e 100 di profilo
(`PROFONDITA` in `web/limiti.js`): così suono e giudizio arrivano con il bacino alla stessa altezza dai due lati. Vengono dai video di una persona: sono provvisorie.
Le ginocchia si giudicano una per una rispetto alla punta del piede. La soglia viene da pochi video di due persone: è provvisoria.
Se il ginocchio cede poco (`ginocchio_punta` nel CSV tra -0,13 e -0,17) non si giudica: lì finisce anche qualche squat giusto.
I talloni sono "sollevati" se restano su per almeno un terzo del tempo passato in basso (`max_heel_lift_m` nel CSV),
rispetto a com'erano in piedi subito prima di quella ripetizione: così una calibrazione fatta con poca luce non rovina tutta la serie.
Da davanti è una misura grossolana e il limite è largo: si segnalano solo i talloni alzati molto. Anche questo è provvisorio.

Il telefono può essere un po' storto: tutti i punti vengono raddrizzati prima di misurare schiena e profondità (`telefono_storto_deg` nel CSV).
La pendenza si legge dalle righe verticali della stanza, come porte, finestre, mobili e rack (`web/verticale.js`), partendo da quella del corpo:
da fermo in piedi la linea da metà piede alle spalle fa da filo a piombo, ma anche chi sta fermo pende di qualche grado (`_leggiPendenza` in `web/engine.js`).
Sui sei video di prova ruotati da -15 a +15 gradi l'errore è al massimo di 0,6 gradi. Se la stanza non ha righe chiare (muro vuoto, all'aperto)
resta la lettura dal corpo, che sbaglia di circa 3 gradi, a volte 5. Due volte al secondo si ricontrolla: se il telefono si è spostato la correzione
cambia da sola in circa un secondo, senza righe solo quando si sta fermi in piedi. Nella ripetizione in cui si è mosso l'inclinazione della schiena non viene giudicata.
Oltre 20 gradi l'app chiede di raddrizzarlo. Il sensore di inclinazione del telefono non si usa: su iPhone richiederebbe un permesso in più.

### Limiti

Tutti i limiti stanno in `web/limiti.js`. La stessa ripetizione, letta con fotogrammi diversi, dà misure un po' diverse: fino a 5 gradi la schiena, 14 la testa.
Perciò l'errore scatta solo oltre il limite più questo rumore. In mezzo il caso è incerto: l'esito è "Nessun errore", non "Perfetto".
Un falso errore pesa più di un errore sfuggito. La profondità non ha zona incerta, perché deve andare d'accordo con il suono.

I limiti sono uguali per tutti finché non si fanno gli **squat di prova** (scheda "Limiti su misura", facoltativi, `web/prova.js`): cinque squat fatti bene, guidati dalla voce.
Si scarta il più diverso e degli altri si tiene il valore di mezzo; il margine è più largo per chi è meno regolare. Fronte e lato si provano separatamente.
Se gli squat sono troppo diversi, o oltre i limiti di sicurezza, l'app dice perché e fa rifare la prova: una tecnica sbagliata non può diventare il riferimento.
I limiti su misura possono essere anche più severi, ma l'errore non scatta mai prima del limite di partenza; la profondità si può solo allargare, al massimo di 10 gradi. Non cambiano mai da soli: se la tecnica peggiora l'app deve accorgersene.
C'è una sola prova per telefono, salvata lì; vale per il primo che si allena, chi gli dà il cambio usa i limiti di tutti (`su_misura` nel CSV).

### Allenamento

L'allenamento può essere a serie (ripetizioni e recupero a scelta, `web/obiettivo.js`) o libero, con profondità
"mezzo squat" o "parallelo". "Perfetto" vuol dire che da quel lato si è misurato tutto e non c'erano errori; se qualcosa non si vedeva
l'esito è "Nessun errore" e la voce dice solo il numero. Il riepilogo elenca cosa è stato controllato e cosa no (`web/controlli.js`, colonne `vista` e `controllati` nel CSV):

| Controllo | Di fronte | Di profilo |
|---|---|---|
| Profondità, inclinazione della schiena | sì | sì |
| Ginocchia, talloni | sì | no |
| Curva della schiena, testa | no | sì |

Se gli errori sono più d'uno la voce dice solo il più importante; nel CSV restano tutti.
Alla fine il riepilogo chiede "Quanti ne hai fatti davvero?": la risposta resta nel CSV (`squat_veri`, con `allenamento` che tiene insieme le righe dello stesso allenamento).

Mentre si scende, un suono breve avvisa appena si è alla profondità scelta: una volta sola per ripetizione, e dopo il suono il giudizio non può più essere "Poco profondo".
Se la voce sta parlando non si ferma, ma si abbassa per un terzo di secondo: il suono si deve sentire sopra. Si spegne dalla scheda Voce; "Muto", durante l'allenamento, spegne voce e suono.

Di ogni ripetizione si misurano i tempi (`web/ritmo.js`, colonne `discesa_s`, `risalita_s` e `risalita_gradi_s` nel CSV), tra un decimo e nove decimi della discesa
e nella prima metà della risalita: in cima e in fondo ci si muove appena. Se manca un pezzo del movimento restano vuoti.
Due discese di fila sotto 0,35 secondi e la voce dice di scendere più piano, al massimo ogni 3 ripetizioni: è un consiglio, non un errore, e lo squat resta giusto.
La stanchezza si cerca serie per serie, da 6 ripetizioni in su, confrontando le ultime con le prime: risalita più lenta di almeno il 30% o ginocchia piegate almeno 15 gradi in meno.
Non si dice durante la serie, ma nel recupero e nel riepilogo, che mostra anche l'andamento di velocità e profondità (toccando una barra se ne legge il valore).
Nei video veri nessuno era stanco e nessuno scendeva troppo in fretta: tutte queste soglie sono provvisorie.

### Raccolta dati

Rumore e margini vengono da pochi video: servono registrazioni di 4 o 5 persone di altezza diversa. Aprendo l'app con `?raccolta` in fondo all'indirizzo compare una scheda in più:
si scelgono persona (una lettera, niente nomi), altezza e tipo di serie, si fa la serie, si dice quanti squat erano e si scarica un file con i soli punti del corpo, niente video.
Le serie sono 8: 10 squat buoni di fronte e 10 di lato, poi 5 per ogni errore (poco profondi, ginocchia in dentro, talloni alzati, schiena inclinata, schiena curva, testa bassa), senza pesi.

```
node strumenti/prova_limiti.mjs cartella-con-i-file
```

Rifà ogni serie con il motore attuale e stampa, persona per persona: squat contati, squat buoni segnati sbagliati, errori visti, con i limiti di tutti e su misura,
e quanto ballano le misure. Almeno una persona va tenuta da parte per la verifica. I file `raccolta-*.json` non vanno nel repo, che è pubblico: git li ignora e i controlli li bloccano.

### Voci

Voci (clip generate con `strumenti/genera_voci.py`, tagliate e normalizzate nel volume):

- Serena: [Piper it_IT-serena-high](https://huggingface.co/rhasspy/piper-voices/tree/main/it/it_IT/serena/high), CC BY 4.0
- Giovanni: [Kyutai Pocket TTS](https://huggingface.co/kyutai/pocket-tts), CC BY 4.0, voce da Mozilla Common Voice

## Controlli

Ogni pull request verso `main` passa cinque controlli (`.github/workflows/controlli.yml`):

- **Conteggio**: corpi finti fanno squat, alzano un piede, si girano, si danno il cambio; conto e giudizi devono restare giusti, anche dopo gli squat di prova.
- **App in Chrome**: l'app vera conta tre squat di un corpo finto, fa la prova e la raccolta dati, e parte con i modelli veri.
- **Offline**: `web/sw.js` elenca tutti i file, la sua versione cambia quando cambia `web/`, e senza rete l'allenamento parte.
- **Voci**: ogni frase registrata usata nel codice esiste per tutte le voci.
- **Niente video o file pesanti**: il repo è pubblico.

Sul computer servono Node 24 e Chrome:

```
cd test && npm ci && npm test
```

L'ultimo controllo su GitHub arriva a file già pubblicato. Per fermarlo prima del push, una volta sola: `git config core.hooksPath .githooks`

## Versione desktop (Python)

```
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python avvia_squat.py            # --preciso: modello più accurato, --muto: senza voce
```

Tasti: `C` ricalibra · `M` voce on/off · `Q` esci.
La voce usa il comando `say` di macOS.
