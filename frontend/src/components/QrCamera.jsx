import { useEffect, useRef, useState } from "react";
import { BrowserQRCodeReader } from "@zxing/browser";

export default function QrCamera({ onCode }) {
  const videoRef = useRef(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    let controls;
    let emptyFrames = 0;
    let lastCode = "";
    const reader = new BrowserQRCodeReader();

    reader.decodeFromConstraints(
      { audio: false, video: { facingMode: { ideal: "environment" } } },
      videoRef.current,
      (result) => {
        if (!result) {
          emptyFrames += 1;
          if (emptyFrames > 8) lastCode = "";
          return;
        }

        emptyFrames = 0;
        const code = result.getText().trim();
        if (code && code !== lastCode) {
          lastCode = code;
          onCode(code);
        }
      },
    ).then((scannerControls) => {
      controls = scannerControls;
      if (!active) controls.stop();
    }).catch(() => {
      if (active) {
        setError("Caméra inaccessible. Vérifiez les autorisations du navigateur ou saisissez le numéro étudiant manuellement.");
      }
    });

    return () => {
      active = false;
      controls?.stop();
    };
  }, [onCode]);

  return (
    <div className="scan-camera">
      <div className="scan-camera-view">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          aria-label="Aperçu de la caméra pour scanner un QR code"
          onLoadedMetadata={() => setReady(true)}
        />
        <span className="scan-reticle" aria-hidden="true" />
      </div>
      {error ? (
        <p className="scan-camera-error" role="alert">{error}</p>
      ) : (
        <p className="muted">{ready ? "Placez le QR code dans le cadre. Le scan est automatique." : "Demande d’accès à la caméra…"}</p>
      )}
    </div>
  );
}
