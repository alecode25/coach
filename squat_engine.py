import cv2
import csv
import os
import time
import math
import shutil
import subprocess
import numpy as np
import mediapipe as mp


# ==========================================
# 1. ONE EURO FILTER (Anti-tremolio 3D)
# ==========================================
class OneEuroFilter:
    def __init__(self, t0, x0, min_cutoff=1.2, beta=0.05, d_cutoff=1.0):
        self.min_cutoff = float(min_cutoff)
        self.beta = float(beta)
        self.d_cutoff = float(d_cutoff)
        self.x_prev = np.array(x0, dtype=float)
        self.dx_prev = np.zeros_like(self.x_prev)
        self.t_prev = float(t0)

    def _alpha(self, t_e, cutoff):
        r = 2.0 * math.pi * cutoff * t_e
        return r / (r + 1.0)

    def __call__(self, t, x):
        t = float(t)
        x = np.array(x, dtype=float)
        t_e = t - self.t_prev
        if t_e <= 1e-6:
            return self.x_prev

        a_d = self._alpha(t_e, self.d_cutoff)
        dx = (x - self.x_prev) / t_e
        dx_hat = a_d * dx + (1.0 - a_d) * self.dx_prev

        cutoff = self.min_cutoff + self.beta * np.abs(dx_hat)
        a = self._alpha(t_e, cutoff)
        x_hat = a * x + (1.0 - a) * self.x_prev

        self.x_prev = x_hat
        self.dx_prev = dx_hat
        self.t_prev = t
        return x_hat


# ==========================================
# 2. MOTORE BIOMECCANICO + MACCHINA A STATI
# ==========================================
# Indici MediaPipe per lato (0 = sinistro, 1 = destro)
SPALLA, ANCA, GINOCCHIO = (11, 12), (23, 24), (25, 26)
CAVIGLIA, TALLONE, PUNTA = (27, 28), (29, 30), (31, 32)
INDICI = SPALLA + ANCA + GINOCCHIO + CAVIGLIA + TALLONE + PUNTA

# Soglie degli errori
SOGLIA_TALLONE_M = 0.045
SOGLIA_TALLONE_PROFILO_M = 0.065  # piu' alta: di profilo la misura e' meno precisa
SOGLIA_VALGO = 0.82
SOGLIA_SCHIENA_DEG = 8.0


FRASI_ERRORI = {
    "POCO PROFONDO": "Scendi di più",
    "TALLONI SOLLEVATI": "Tieni i talloni a terra",
    "GINOCCHIA IN DENTRO": "Spingi le ginocchia in fuori",
    "SCHIENA TROPPO INCLINATA": "Tieni il petto più alto, schiena più dritta",
}


class Voce:
    """Sintesi vocale con il comando 'say' di macOS, senza bloccare il video."""
    def __init__(self, attiva=True, voce="Alice"):
        self.attiva = attiva and shutil.which("say") is not None
        self.voce = voce
        self.proc = None

    def parla(self, testo):
        if not self.attiva:
            return
        if self.proc is not None and self.proc.poll() is None:
            self.proc.terminate()  # interrompe la frase precedente
        try:
            self.proc = subprocess.Popen(["say", "-v", self.voce, "-r", "185", testo])
        except OSError:
            self.attiva = False


class SquatBiomechanicsEngine:
    def __init__(self, log_csv="log_allenamento.csv", voce=True):
        self.log_csv = log_csv
        self.voce = Voce(voce)
        self._init_csv()
        self.rep_count = 0
        self.ultimo_risultato = ""
        self.profilo = False
        self.lato = 0  # lato piu visibile, usato di profilo
        self.ultimo_t = None
        self.filtri = {}
        self.reset_calibration()

    def _init_csv(self):
        if not os.path.exists(self.log_csv):
            with open(self.log_csv, mode="w", newline="") as f:
                csv.writer(f).writerow([
                    "timestamp", "rep", "min_knee_angle", "hip_knee_diff_m",
                    "max_heel_lift_m", "min_knee_ratio", "torso_excess_deg", "esito"
                ])

    def reset_calibration(self, testo="RESTA FERMO IN PIEDI (Calibrazione...)"):
        self.state = "CALIBRATING"  # CALIBRATING -> IDLE -> DISCESA -> RISALITA
        self.calib_buffer = []
        self.baseline = None
        self.cambio_vista_da = None
        self.feedback_text = testo
        self.feedback_color = (200, 140, 0)

    def _filtra(self, chiave, t, valore, beta):
        if chiave not in self.filtri:
            self.filtri[chiave] = OneEuroFilter(t, valore, min_cutoff=1.5, beta=beta)
        return self.filtri[chiave](t, valore)

    @staticmethod
    def _angle_3d(a, b, c):
        ba = a - b
        bc = c - b
        cos_val = np.dot(ba, bc) / (np.linalg.norm(ba) * np.linalg.norm(bc) + 1e-6)
        return float(np.degrees(np.arccos(np.clip(cos_val, -1.0, 1.0))))

    def _aggiorna_vista(self, p3, vis):
        # Quanto sono ruotate anche e spalle: 0 = frontale, 90 = profilo
        dx = abs(p3[23][0] - p3[24][0]) + abs(p3[11][0] - p3[12][0])
        dz = abs(p3[23][2] - p3[24][2]) + abs(p3[11][2] - p3[12][2])
        rotazione = math.degrees(math.atan2(dz, dx))
        # Due soglie diverse, per non saltare avanti e indietro
        self.profilo = rotazione > (40.0 if self.profilo else 55.0)

        punteggio = [sum(vis[g[i]] for g in (ANCA, GINOCCHIO, CAVIGLIA, TALLONE, PUNTA))
                     for i in (0, 1)]
        if self.state in ("CALIBRATING", "IDLE") and punteggio[1 - self.lato] > punteggio[self.lato] + 0.3:
            self.lato = 1 - self.lato

    def update(self, t, lm_3d, lm_2d, aspect):
        """lm_3d: world landmarks; lm_2d: landmark immagine; aspect: larghezza / altezza."""
        # Persona persa per piu di un secondo: si annulla la ripetizione in corso
        if self.ultimo_t is not None and t - self.ultimo_t > 1.0:
            self.filtri.clear()
            if self.state == "RISALITA" and self._risalita_avanzata():
                self._chiudi_rep(t)  # si e' girato/uscito a rep finita: valuta comunque
            elif self.state in ("DISCESA", "RISALITA"):
                self.state = "IDLE"
        self.ultimo_t = t

        vis = {i: lm_2d[i].visibility for i in INDICI}
        p3 = {i: self._filtra(("3d", i), t, [lm_3d[i].x, lm_3d[i].y, lm_3d[i].z], 2.0)
              for i in INDICI}
        p2 = {i: self._filtra(("2d", i), t, [lm_2d[i].x * aspect, lm_2d[i].y], 5.0)
              for i in INDICI}

        self._aggiorna_vista(p3, vis)
        lati = [self.lato] if self.profilo else [0, 1]

        ginocchio = float(np.mean([self._angle_3d(p3[ANCA[i]], p3[GINOCCHIO[i]], p3[CAVIGLIA[i]])
                                   for i in lati]))
        media = lambda gruppo: np.mean([p3[gruppo[i]] for i in lati], axis=0)
        anche, spalle = media(ANCA), media(SPALLA)
        schiena = self._angle_3d(spalle, anche, anche + np.array([0.0, -1.0, 0.0]))
        hip_knee = float(media(GINOCCHIO)[1] - anche[1])

        larghezza = lambda g: np.linalg.norm(p3[g[0]][[0, 2]] - p3[g[1]][[0, 2]])
        valgo = larghezza(GINOCCHIO) / (larghezza(CAVIGLIA) + 1e-6)

        # Talloni: differenza verticale punta-tallone nell'immagine, solo per i piedi visibili
        # Di profilo i landmark del piede sono instabili: serve una visibilita' alta
        vmin = 0.7 if self.profilo else 0.5
        piedi = {i: float(p2[PUNTA[i]][1] - p2[TALLONE[i]][1])
                 for i in (0, 1) if min(vis[TALLONE[i]], vis[PUNTA[i]]) > vmin}

        if self.state == "CALIBRATING":
            self._calibra(t, ginocchio, p3, p2, piedi, valgo)
            return ginocchio

        if self.state == "IDLE" and self._vista_cambiata(t, ginocchio):
            self.reset_calibration("VISTA CAMBIATA: resta fermo un secondo")
            return ginocchio

        self._macchina_a_stati(t, ginocchio, schiena, hip_knee, valgo, piedi, lati)
        return ginocchio

    def _calibra(self, t, ginocchio, p3, p2, piedi, valgo):
        if ginocchio <= 160.0:
            self.calib_buffer.clear()
            return
        lungh = lambda p, a, b, i: float(np.linalg.norm(p[a[i]] - p[b[i]]))
        self.calib_buffer.append({
            "t": t, "ginocchio": ginocchio, "valgo": valgo, "piedi": piedi,
            "profilo": self.profilo,
            "femore": np.mean([lungh(p3, ANCA, GINOCCHIO, i) for i in (0, 1)]),
            "tibia": np.mean([lungh(p3, GINOCCHIO, CAVIGLIA, i) for i in (0, 1)]),
            "tibia_2d": [lungh(p2, GINOCCHIO, CAVIGLIA, i) for i in (0, 1)],
        })
        b = self.calib_buffer
        if len(b) < 8 or t - b[0]["t"] < 1.2:
            return

        femore_tibia = np.median([x["femore"] / (x["tibia"] + 1e-6) for x in b])
        talloni = {}
        for i in (0, 1):
            valori = [x["piedi"][i] for x in b if i in x["piedi"]]
            if valori:
                talloni[i] = float(np.median(valori))
        self.baseline = {
            "talloni": talloni,
            "ginocchio": float(np.median([x["ginocchio"] for x in b])),
            "max_lean": 38.0 + float(np.clip((femore_tibia - 1.0) * 25.0, 0.0, 15.0)),
            "valgo": float(np.median([x["valgo"] for x in b])),
            "tibia": float(np.median([x["tibia"] for x in b])),
            "tibia_2d": np.median([x["tibia_2d"] for x in b], axis=0),
            "profilo": self.profilo,
        }
        self.state = "IDLE"
        self.feedback_text = "CALIBRATO! Inizia lo Squat"
        self.feedback_color = (0, 180, 0)

    def _vista_cambiata(self, t, ginocchio):
        if self.profilo == self.baseline["profilo"] or ginocchio < self.baseline["ginocchio"] - 12:
            self.cambio_vista_da = None
            return False
        if self.cambio_vista_da is None:
            self.cambio_vista_da = t
        return t - self.cambio_vista_da > 1.0

    def _macchina_a_stati(self, t, ginocchio, schiena, hip_knee, valgo, piedi, lati):
        in_piedi = self.baseline["ginocchio"]
        soglia_inizio = in_piedi - 20.0

        if self.state == "IDLE":
            if ginocchio < soglia_inizio:
                self._inizia_rep(t, ginocchio)
            else:
                if ginocchio > in_piedi - 8.0:  # da fermo, segue piccoli riassestamenti
                    for i, v in piedi.items():
                        vecchio = self.baseline["talloni"].get(i, v)
                        self.baseline["talloni"][i] = 0.95 * vecchio + 0.05 * v
                return

        self._misura(schiena, valgo, piedi, lati)
        if ginocchio < self.min_knee_angle:
            self.min_knee_angle = ginocchio
            self.bottom_hip_knee_diff = hip_knee

        escursione = in_piedi - self.min_knee_angle
        if self.state == "DISCESA":
            # Risalita confermata: 8 gradi sopra il minimo, per due fotogrammi di fila
            if ginocchio > self.min_knee_angle + 8.0:
                self.conferme_su += 1
            else:
                self.conferme_su = 0
            if self.conferme_su >= 2:
                self.state = "RISALITA"
                self.picco_risalita = ginocchio
                self.t_progresso = t
                self.t_risalita = t
                self.feedback_text = "SPINTA..."
            return

        # RISALITA: la rep finisce all'80% della risalita, senza aspettare le gambe tese
        if ginocchio > self.picco_risalita + 2.0:
            self.t_progresso = t  # sta ancora salendo
        self.picco_risalita = max(self.picco_risalita, ginocchio)
        soglia_fine = max(min(in_piedi - 15.0, self.min_knee_angle + 0.75 * escursione),
                          soglia_inizio + 3.0)
        fermo = t - self.t_progresso > 0.7 and self._risalita_avanzata()
        troppo_lunga = t - self.t_risalita > 5.0
        if ginocchio >= soglia_fine or fermo or troppo_lunga:
            self._chiudi_rep(t)
        elif ginocchio < self.picco_risalita - 20.0:
            # Ridiscesa senza essere risalito del tutto
            if self.picco_risalita > self.min_knee_angle + 0.6 * escursione:
                self._chiudi_rep(t)
                self._inizia_rep(t, ginocchio)
            else:
                self.state = "DISCESA"

    def _risalita_avanzata(self):
        """Almeno meta' della risalita fatta: la rep si puo' valutare."""
        escursione = self.baseline["ginocchio"] - self.min_knee_angle
        return self.picco_risalita > self.min_knee_angle + 0.5 * escursione

    def _inizia_rep(self, t, ginocchio):
        self.conferme_su = 0
        self.state = "DISCESA"
        self.inizio_rep = t
        self.min_knee_angle = ginocchio
        self.picco_risalita = ginocchio
        self.bottom_hip_knee_diff = 1.0
        self.max_heel_lift = 0.0
        self.min_knee_ankle_ratio = 1.0
        self.max_torso_lean_excess = 0.0
        self.ultimi = {"tallone": [], "valgo": [], "schiena": []}
        self.feedback_text = "DISCESA..."
        self.feedback_color = (200, 130, 0)

    def _stabile(self, nome, valore, n=3):
        """Mediana degli ultimi n valori: pochi fotogrammi sbagliati non contano."""
        coda = self.ultimi[nome]
        coda.append(valore)
        del coda[:-n]
        return float(np.median(coda)) if len(coda) == n else None

    def _misura(self, schiena, valgo, piedi, lati):
        alzate = [(piedi[i] - self.baseline["talloni"][i]) / (self.baseline["tibia_2d"][i] + 1e-6)
                  for i in lati if i in piedi and i in self.baseline["talloni"]]
        if alzate:
            # Di profilo mediana su 9 fotogrammi: gli scatti del piede vengono scartati
            v = self._stabile("tallone", float(np.mean(alzate)) * self.baseline["tibia"],
                              9 if self.profilo else 3)
            if v is not None:
                self.max_heel_lift = max(self.max_heel_lift, v)

        # Le ginocchia in dentro si vedono solo di fronte
        if not self.profilo:
            v = self._stabile("valgo", valgo / (self.baseline["valgo"] + 1e-6))
            if v is not None:
                self.min_knee_ankle_ratio = min(self.min_knee_ankle_ratio, v)

        v = self._stabile("schiena", schiena - self.baseline["max_lean"])
        if v is not None:
            self.max_torso_lean_excess = max(self.max_torso_lean_excess, v)

    def _chiudi_rep(self, t):
        self.state = "IDLE"
        # Movimenti minimi o troppo rapidi non sono ripetizioni
        if t - self.inizio_rep < 0.6 or self.min_knee_angle > self.baseline["ginocchio"] - 40.0:
            self.feedback_text = "Movimento troppo piccolo: non contato"
            self.voce.parla("Movimento troppo piccolo")
            self.feedback_color = (0, 140, 255)
            return
        self.rep_count += 1
        self._evaluate_rep()

    def _evaluate_rep(self):
        errori = []
        # Di profilo piu' permissivo: un ginocchio a circa 90-100 gradi e' gia una buona profondita'
        diff_max, angolo_max = (0.07, 100.0) if self.profilo else (0.04, 85.0)
        if self.bottom_hip_knee_diff > diff_max and self.min_knee_angle > angolo_max:
            errori.append("POCO PROFONDO")
        # Di profilo il piede non e' misurabile in modo affidabile: controllo solo di fronte
        if not self.profilo and self.max_heel_lift > SOGLIA_TALLONE_M:
            errori.append("TALLONI SOLLEVATI")
        if self.min_knee_ankle_ratio < SOGLIA_VALGO:
            errori.append("GINOCCHIA IN DENTRO")
        if self.max_torso_lean_excess > SOGLIA_SCHIENA_DEG:
            errori.append("SCHIENA TROPPO INCLINATA")

        esito = " + ".join(errori) if errori else "SQUAT PERFETTO"
        self.feedback_color = (0, 0, 220) if errori else (0, 190, 0)
        self.feedback_text = f"REP {self.rep_count}: {esito}"
        self.ultimo_risultato = self.feedback_text

        if errori:
            self.voce.parla(". ".join(FRASI_ERRORI[e] for e in errori))
        else:
            self.voce.parla("Perfetto")

        with open(self.log_csv, mode="a", newline="") as f:
            csv.writer(f).writerow([
                round(time.time(), 2), self.rep_count, round(self.min_knee_angle, 1),
                round(self.bottom_hip_knee_diff, 3), round(self.max_heel_lift, 3),
                round(self.min_knee_ankle_ratio, 2), round(self.max_torso_lean_excess, 1),
                esito
            ])


# ==========================================
# 3. LOOP WEBCAM & VISUALIZZAZIONE PULITA
# ==========================================
def disegna_scheletro(frame, lm_2d):
    h, w, _ = frame.shape
    punti = [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]
    linee = [
        (11, 12), (11, 23), (12, 24), (23, 24),
        (23, 25), (25, 27), (27, 29), (27, 31), (29, 31),
        (24, 26), (26, 28), (28, 30), (28, 32), (30, 32)
    ]
    coords = {i: (int(lm_2d[i].x * w), int(lm_2d[i].y * h))
              for i in punti if lm_2d[i].visibility > 0.5}

    for a, b in linee:
        if a in coords and b in coords:
            cv2.line(frame, coords[a], coords[b], (255, 255, 255), 3)
    for punto in coords.values():
        cv2.circle(frame, punto, 6, (0, 220, 255), -1)
