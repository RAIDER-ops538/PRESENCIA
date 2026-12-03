import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "../api.js";
import Icon from "../components/Icon.jsx";
import { ErrorMessage, LoadingRows } from "../components/PageState.jsx";

export default function EtudiantCarte() {
  const [student, setStudent] = useState(null);
  const [qrToken, setQrToken] = useState("");
  const [qrExpiresAt, setQrExpiresAt] = useState(0);
  const [qrRemainingMs, setQrRemainingMs] = useState(30_000);
  const [qrError, setQrError] = useState("");
  const [presence, setPresence] = useState(null);
  const [presenceError, setPresenceError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/etudiants/moi/profil");
      setStudent(result.etudiant);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshQr = useCallback(async () => {
    try {
      const result = await api("/etudiants/moi/qr-token");
      setQrToken(result.jeton);
      setQrExpiresAt(result.expire_a);
      setQrRemainingMs(Math.max(0, result.expire_a - Date.now()));
      setQrError("");
    } catch (requestError) {
      setQrToken("");
      setQrError(requestError.message);
    }
  }, []);

  const refreshPresence = useCallback(async () => {
    try {
      const result = await api("/etudiants/moi/presence-recente");
      setPresence(result.presence);
      setPresenceError("");
    } catch (requestError) {
      setPresenceError(requestError.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    refreshQr();
    const interval = window.setInterval(refreshQr, 30_000);
    return () => window.clearInterval(interval);
  }, [refreshQr]);
  useEffect(() => {
    if (!qrExpiresAt) return undefined;
    const interval = window.setInterval(() => {
      setQrRemainingMs(Math.max(0, qrExpiresAt - Date.now()));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [qrExpiresAt]);
  useEffect(() => {
    refreshPresence();
    const interval = window.setInterval(refreshPresence, 5000);
    return () => window.clearInterval(interval);
  }, [refreshPresence]);

  return (
    <main className="page-shell">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Espace étudiant</p>
          <h1>Ma carte étudiante</h1>
          <p className="page-description">Présentez ce QR code à votre enseignant pour faire enregistrer votre présence.</p>
        </div>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      {loading ? <LoadingRows count={3} /> : student && (
        <section className="student-card panel" aria-label="Carte étudiante avec QR code">
          <header className="student-card-header">
            <div className="student-card-brand">
              <span className="brand-mark" aria-hidden="true">U</span>
              <span><strong>Université</strong><small>Carte d’accès étudiante</small></span>
            </div>
            <span className={`badge ${student.actif ? "badge-success" : "badge-danger"}`}>
              <Icon name={student.actif ? "shield" : "lock"} size={13} className="badge-icon" />
              {student.actif ? "Compte actif" : "Compte désactivé"}
            </span>
          </header>
          <div className="student-card-main">
            <div className="student-card-copy">
              <div className="student-card-identity">
                <span className="student-avatar" aria-hidden="true">
                  {`${student.prenom?.[0] || ""}${student.nom?.[0] || ""}`.toUpperCase()}
                </span>
                <div>
                  <p className="eyebrow">Étudiante</p>
                  <h2>{student.prenom} {student.nom}</h2>
                </div>
              </div>
              <dl className="student-card-details">
                <div>
                  <dt>Matricule</dt>
                  <dd className="mono">{student.numero_etudiant}</dd>
                </div>
                <div>
                  <dt>Groupe / classe</dt>
                  <dd>{student.groupe_nom}</dd>
                </div>
              </dl>
              <p className="student-card-note">Ce QR code se renouvelle automatiquement pour protéger votre pointage. Présentez-le directement à votre enseignant.</p>
            </div>
            <div className="student-card-qr-panel">
              {qrToken ? (
                <div className="student-card-qr-frame">
                  <QRCodeSVG
                    value={qrToken}
                    size={208}
                    level="M"
                    title="QR code étudiant temporaire"
                    bgColor="#ffffff"
                    fgColor="#0f172a"
                  />
                </div>
              ) : <div className="student-card-qr-loading">Chargement du QR code…</div>}
              <span>Présentez votre carte au scanner</span>
              {qrToken && (
                <div className="qr-token-status" role="timer" aria-label={`Renouvellement du QR code dans ${Math.ceil(qrRemainingMs / 1000)} secondes`}>
                  <div className="qr-token-progress" role="progressbar" aria-label="Durée de validité du QR code" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round((qrRemainingMs / 30_000) * 100)}>
                    <span style={{ width: `${Math.min(100, Math.max(0, (qrRemainingMs / 30_000) * 100))}%` }} />
                  </div>
                  <small><Icon name="refresh" size={13} />{qrRemainingMs > 0 ? `Nouveau code dans ${Math.ceil(qrRemainingMs / 1000)} s` : "Renouvellement du code…"}</small>
                </div>
              )}
            </div>
          </div>
          <div className={`student-card-status ${presence ? `has-presence presence-${presence.statut}` : ""}`} aria-live="polite">
            <Icon
              name={presence?.statut === "retard" ? "clock" : "checkCircle"}
              size={18}
              className="student-card-status-icon"
            />
            <div>
              <strong>{presence
                ? presence.statut === "retard" ? "Retard enregistré" : "Présence enregistrée"
                : "Carte active · Prête pour le scan"}</strong>
              {presence && (
                <p>{presence.cours_intitule} · {presence.heure_scan}</p>
              )}
            </div>
            {presence && (
              <span className={`badge ${presence.statut === "retard" ? "badge-warning" : "badge-success"}`}>
                {presence.statut === "retard" ? "Retard" : "Présent"}
              </span>
            )}
          </div>
        </section>
      )}
      {qrError && <ErrorMessage message={qrError} />}
      {presenceError && <ErrorMessage message={presenceError} />}
    </main>
  );
}
