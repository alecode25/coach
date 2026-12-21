"""Avvia la webcam e passa i landmark a SquatBiomechanicsEngine."""
import sys
import time

import cv2
import mediapipe as mp

from squat_engine import SquatBiomechanicsEngine, disegna_scheletro

mp_pose = mp.solutions.pose


def main():
    motore = SquatBiomechanicsEngine(voce="--muto" not in sys.argv)
    pose = mp_pose.Pose(
        model_complexity=2 if "--preciso" in sys.argv else 1,  # 2 = piu preciso ma lento
        smooth_landmarks=False,  # il motore ha gia il filtro 1 Euro
        min_detection_confidence=0.6,
        min_tracking_confidence=0.6,
    )
    cap = cv2.VideoCapture(0)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

    prima = time.monotonic()
    fps = 0.0

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break

        risultati = pose.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        testo, colore = "INQUADRA TUTTO IL CORPO", (0, 140, 255)

        if risultati.pose_landmarks and risultati.pose_world_landmarks:
            lm_2d = risultati.pose_landmarks.landmark
            disegna_scheletro(frame, lm_2d)

            # Almeno una caviglia visibile, altrimenti le misure non hanno senso
            if max(lm_2d[27].visibility, lm_2d[28].visibility) >= 0.45:
                angolo = motore.update(time.monotonic(), risultati.pose_world_landmarks.landmark,
                                       lm_2d, frame.shape[1] / frame.shape[0])
                testo, colore = motore.feedback_text, motore.feedback_color
                cv2.putText(frame, f"{int(angolo)} deg - {'PROFILO' if motore.profilo else 'FRONTE'}", (20, 110),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 255, 255), 2)

        cv2.rectangle(frame, (0, 0), (frame.shape[1], 70), colore, -1)
        cv2.putText(frame, testo, (20, 48), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2)

        adesso = time.monotonic()
        fps = 0.9 * fps + 0.1 / max(adesso - prima, 1e-6)
        prima = adesso
        alto, largo = frame.shape[:2]
        cv2.putText(frame, f"{fps:.0f} fps", (largo - 130, 110),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 255, 255), 2)
        # L'ultimo risultato resta visibile anche durante la rep successiva
        cv2.putText(frame, motore.ultimo_risultato, (20, alto - 25),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)

        cv2.imshow("Squat Engine - C: Ricalibra | M: Voce on/off | Q: Esci", frame)
        tasto = cv2.waitKey(1) & 0xFF
        if tasto == ord("q"):
            break
        if tasto == ord("m"):
            motore.voce.attiva = not motore.voce.attiva
        if tasto == ord("c"):
            motore.reset_calibration()

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
