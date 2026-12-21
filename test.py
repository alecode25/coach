import time
import cv2
import joblib
import numpy as np
import mediapipe as mp
import numpy.random._pickle as np_pickle

# Il modello e' stato salvato con NumPy 2, qui c'e' NumPy 1 (richiesto da MediaPipe).
# Il generatore casuale salvato nel file serve solo all'addestramento: lo scartiamo.
class _RngScartato:
    def __setstate__(self, stato):
        pass

np_pickle.__bit_generator_ctor = lambda *args: _RngScartato()
np_pickle.__generator_ctor = lambda *args: None

modello = joblib.load('modello_squat.pkl')

ETICHETTE = {
    0: "SQUAT PERFETTO",
    1: "POCO PROFONDO (Scendi di piu)",
    2: "SCHIENA TROPPO INCLINATA",
    3: "GINOCCHIA NON ALLINEATE",
    4: "TALLONI SOLLEVATI / CAVIGLIE RIGIDE",
    5: "SQUAT BUONO (leggero sbilanciamento)"
}

class FiltroUnEuro:
    """Filtro 1 Euro: toglie il tremolio da fermo, con poco ritardo in movimento."""

    def __init__(self, min_cutoff=1.0, beta=5.0, d_cutoff=1.0):
        self.min_cutoff = min_cutoff  # piu basso = piu fermo, ma piu ritardo
        self.beta = beta              # piu alto = meno ritardo nei movimenti veloci
        self.d_cutoff = d_cutoff
        self.reset()

    def reset(self):
        self.x = self.dx = self.t = None

    @staticmethod
    def _alpha(cutoff, dt):
        return 1.0 / (1.0 + 1.0 / (2 * np.pi * cutoff * dt))

    def __call__(self, x, t):
        if self.x is None:
            self.x, self.dx, self.t = x, np.zeros_like(x), t
            return x
        dt = max(t - self.t, 1e-6)
        a_d = self._alpha(self.d_cutoff, dt)
        self.dx = a_d * (x - self.x) / dt + (1 - a_d) * self.dx
        a = self._alpha(self.min_cutoff + self.beta * np.abs(self.dx), dt)
        self.x = a * x + (1 - a) * self.x
        self.t = t
        return self.x

def filtra_landmark(landmark, filtro, t):
    """Sovrascrive x, y, z dei landmark con i valori filtrati."""
    valori = filtro(np.array([[p.x, p.y, p.z] for p in landmark]), t)
    for p, (x, y, z) in zip(landmark, valori):
        p.x, p.y, p.z = x, y, z

filtro_2d = FiltroUnEuro()
filtro_3d = FiltroUnEuro()

mp_pose = mp.solutions.pose
pose = mp_pose.Pose(
    model_complexity=2,
    smooth_landmarks=False,  # lo fa il filtro 1 Euro
    min_detection_confidence=0.6,
    min_tracking_confidence=0.6
)

def calcola_angolo_3d(a, b, c):
    a, b, c = np.array(a), np.array(b), np.array(c)
    ba = a - b
    bc = c - b
    coseno = np.dot(ba, bc) / (np.linalg.norm(ba) * np.linalg.norm(bc) + 1e-6)
    return np.degrees(np.arccos(np.clip(coseno, -1.0, 1.0)))

def disegna_scheletro_pulito(frame, lm):
    h, w, _ = frame.shape
    punti_utili = [11, 12, 23, 24, 25, 26, 27, 28, 31, 32]
    connessioni = [
        (11, 12), (11, 23), (12, 24), (23, 24),
        (23, 25), (25, 27), (27, 31),
        (24, 26), (26, 28), (28, 32)
    ]
    coords = {idx: (int(lm[idx].x * w), int(lm[idx].y * h))
              for idx in punti_utili if lm[idx].visibility > 0.45}

    for p1, p2 in connessioni:
        if p1 in coords and p2 in coords:
            cv2.line(frame, coords[p1], coords[p2], (255, 255, 255), 3)
    for pt in coords.values():
        cv2.circle(frame, pt, 6, (0, 220, 255), -1)

cap = cv2.VideoCapture(0)
cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

ripetizioni = 0
in_squat = False
angolo_minimo_rep = 180.0
features_punto_basso = None
stato_testo = "PRONTO (Inizia lo squat)"
colore_barra = (200, 130, 0)

# Offset di calibrazione caviglia (compensa la prospettiva frontale della webcam)
offset_caviglia = 0.0

while cap.isOpened():
    ret, frame = cap.read()
    if not ret:
        break

    immagine_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    risultati = pose.process(immagine_rgb)

    if risultati.pose_landmarks and risultati.pose_world_landmarks:
        lm_2d = risultati.pose_landmarks.landmark
        lm_3d = risultati.pose_world_landmarks.landmark

        adesso = time.monotonic()
        filtra_landmark(lm_2d, filtro_2d, adesso)
        filtra_landmark(lm_3d, filtro_3d, adesso)

        # Basta che ALMENO UNA caviglia sia visibile (risolve la sparizione di profilo!)
        vis_sx = lm_2d[27].visibility
        vis_dx = lm_2d[28].visibility

        if max(vis_sx, vis_dx) < 0.45:
            stato_testo = "INQUADRA LE GAMBE"
            colore_barra = (0, 140, 255)
        else:
            disegna_scheletro_pulito(frame, lm_2d)

            def p3(idx):
                return [lm_3d[idx].x, lm_3d[idx].y, lm_3d[idx].z]

            l_knee_ang = calcola_angolo_3d(p3(23), p3(25), p3(27))
            r_knee_ang = calcola_angolo_3d(p3(24), p3(26), p3(28))
            l_hip_ang  = calcola_angolo_3d(p3(11), p3(23), p3(25))
            r_hip_ang  = calcola_angolo_3d(p3(12), p3(24), p3(26))

            # Usa la caviglia piu visibile se sei di profilo, altrimenti entrambe
            raw_l_ank = calcola_angolo_3d(p3(25), p3(27), p3(31))
            raw_r_ank = calcola_angolo_3d(p3(26), p3(28), p3(32))
            if vis_sx > vis_dx + 0.25:
                raw_r_ank = raw_l_ank
            elif vis_dx > vis_sx + 0.25:
                raw_l_ank = raw_r_ank

            # Normalizza l'angolo della caviglia sulla scala del dataset (~39.5 deg)
            l_ank_ang = np.clip(raw_l_ank - offset_caviglia, 30.0, 75.0)
            r_ank_ang = np.clip(raw_r_ank - offset_caviglia, 30.0, 75.0)

            spine_angle = l_hip_ang
            torso_lean = 180.0 - spine_angle
            l_knee_lat = abs(lm_2d[25].x - lm_2d[27].x)
            r_knee_lat = abs(lm_2d[26].x - lm_2d[28].x)
            symmetry_score = abs(l_knee_ang - r_knee_ang) + abs(l_hip_ang - r_hip_ang)
            hip_depth = (lm_2d[23].y + lm_2d[24].y) / 2

            angolo_ginocchio = (l_knee_ang + r_knee_ang) / 2

            # FASE 1: Discesa
            if angolo_ginocchio < 135:
                if not in_squat:
                    in_squat = True
                    angolo_minimo_rep = 180.0
                    stato_testo = "DISCESA IN CORSO..."
                    colore_barra = (200, 130, 0)

                if angolo_ginocchio < angolo_minimo_rep:
                    angolo_minimo_rep = angolo_ginocchio
                    # Se non ancora calibrato, allinea automaticamente la caviglia base alla prima discesa
                    if offset_caviglia == 0.0:
                        offset_caviglia = ((raw_l_ank + raw_r_ank) / 2) - 39.5

                    features_punto_basso = [[
                        l_knee_ang, r_knee_ang, l_hip_ang, r_hip_ang,
                        l_ank_ang, r_ank_ang, spine_angle, torso_lean,
                        l_knee_lat, r_knee_lat, symmetry_score, hip_depth
                    ]]

            # FASE 2: Risalita -> Giudizio
            elif angolo_ginocchio > 155 and in_squat:
                in_squat = False
                if features_punto_basso is not None:
                    ripetizioni += 1
                    classe_id = int(modello.predict(features_punto_basso)[0])
                    stato_testo = f"REP {ripetizioni}: {ETICHETTE.get(classe_id, '')}"
                    colore_barra = (0, 190, 0) if classe_id in [0, 5] else (0, 0, 220)
                    features_punto_basso = None

            pos_g = (int(lm_2d[25].x * frame.shape[1]) + 15, int(lm_2d[25].y * frame.shape[0]))
            cv2.putText(frame, f"{int(angolo_ginocchio)} deg", pos_g,
                        cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 255), 2)

    else:
        # Persona persa: si riparte da zero, senza trascinare le vecchie posizioni
        filtro_2d.reset()
        filtro_3d.reset()

    cv2.rectangle(frame, (0, 0), (frame.shape[1], 70), colore_barra, -1)
    cv2.putText(frame, stato_testo, (20, 48),
                cv2.FONT_HERSHEY_SIMPLEX, 0.95, (255, 255, 255), 3)

    cv2.imshow('AI Personal Trainer - C: Ricalibra | Q: Esci', frame)
    tasto = cv2.waitKey(10) & 0xFF
    if tasto == ord('q'):
        break
    elif tasto == ord('c'):
        offset_caviglia = 0.0
        stato_testo = "CALIBRAZIONE AZZERATA (Fai 1 squat buono)"

cap.release()
cv2.destroyAllWindows()


