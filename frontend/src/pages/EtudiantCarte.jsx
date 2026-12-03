import { useCallback, useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import Icon from "../components/Icon.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { EmptyState, ErrorMessage, LoadingRows } from "../components/PageState.jsx";

export default function EtudiantCarte() {
  const location = useLocation();
  const navigate = useNavigate();
  const [student, setStudent] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [qrToken, setQrToken] = useState("");
  const [qrExpiresAt, setQrExpiresAt] = useState(0);
  const [qrRemainingMs, setQrRemainingMs] = useState(30_000);
  const [qrError, setQrError] = useState("");
  const [qrOpen, setQrOpen] = useState(false);
  const [presence, setPresence] = useState(null);
  const [presenceError, setPresenceError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [profileResult, attendanceResult] = await Promise.all([
        api("/etudiants/moi/profil"),
        api("/etudiants/moi/assiduite"),
      ]);
      setStudent(profileResult.etudiant);
      setDashboard(attendanceResult);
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
    if (!location.state?.ouvrirCarteEtudiante) return;
    setQrOpen(true);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);
  useEffect(() => {
    if (location.state?.ouvrirCarteEtudiante) {
      setQrOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location, navigate]);
  useEffect(() => {
    if (!qrOpen) return undefined;
    refreshQr();
    const interval = window.setInterval(refreshQr, 30_000);
    return () => window.clearInterval(interval);
  }, [qrOpen, refreshQr]);
  useEffect(() => {
    if (!qrExpiresAt || !qrOpen) return undefined;
    const interval = window.setInterval(() => {
      setQrRemainingMs(Math.max(0, qrExpiresAt - Date.now()));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [qrExpiresAt, qrOpen]);
  useEffect(() => {
    refreshPresence();
    const interval = window.setInterval(refreshPresence, 5000);
    return () => window.clearInterval(interval);
  }, [refreshPresence]);
  useEffect(() => {
    if (!qrOpen) return undefined;
    function closeOnEscape(event) {
      if (event.key === "Escape") setQrOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [qrOpen]);

  const stats = dashboard?.resume || {};
  const history = dashboard?.seances || [];
  const latest = history[0] || null;
  const metrics = useMemo(() => [
    { label: "Présent", mobileLabel: "Présent", value: stats.nombre_presents, icon: "checkCircle", tone: "green", note: "Statut validé" },
    { label: "Départ anticipé", mobileLabel: "Départ ant.", value: stats.nombre_depart_anticipes, icon: "logout", tone: "purple", note: "Pointage de fin avant l’horaire" },
    { label: "Arrivée tardive", mobileLabel: "Tardive", value: stats.nombre_retards, icon: "clock", tone: "cyan", note: "Pointage début après 15 min" },
    { label: "Absent", mobileLabel: "Absent", value: stats.nombre_absences, icon: "alertCircle", tone: "red", note: `${Number(stats.nombre_absences_justifiees || 0)} justifiée${Number(stats.nombre_absences_justifiees || 0) === 1 ? "" : "s"}` },
  ], [stats]);
  const rate = Math.min(100, Math.max(0, Number(stats.taux_assiduite || 0)));

  return (
    <main className="page-shell student-dashboard">
      {!loading && student && (
        <section className="student-mobile-hero" aria-label="Résumé étudiant">
          <div className="student-mobile-greeting">
            <span className="student-mobile-avatar">{`${student.prenom?.[0] || ""}${student.nom?.[0] || ""}`.toUpperCase()}</span>
            <span className="student-mobile-greeting-copy">
              <strong>Bonjour, {student.prenom}</strong>
              <small>{student.groupe_nom || "Espace étudiant"}</small>
            </span>
            <button type="button" className="student-mobile-action" onClick={() => setQrOpen(true)} aria-label="Afficher ma carte QR" title="Afficher ma carte QR">
              <Icon name="scan" size={19} />
            </button>
            <Link to="/etudiant/notifications" className="student-mobile-action" aria-label="Notifications">
              <Icon name="bell" size={19} />
            </Link>
          </div>
          <div className="student-mobile-last-session">
            <p className="student-mobile-overline">
              DERNIÈRE SÉANCE · {latest ? formatMobileDate(latest.date_seance) : "VOTRE PARCOURS"}
            </p>
            <h2>{latest?.cours_intitule || "Aucune séance enregistrée"}</h2>
            {latest ? (
              <>
                <div className="student-mobile-times">
                  <div><Icon name="login" size={17} /><span><small>Début</small><strong className="tabular">{latest.heure_pointage_debut || "—"}</strong></span></div>
                  <div><Icon name="logout" size={17} /><span><small>Fin</small><strong className="tabular">{latest.heure_pointage_fin || "—"}</strong></span></div>
                </div>
                <div className={`student-mobile-attendance status-${latest.statut}`}>
                  <Icon name={latest.statut === "absent" ? "x" : latest.statut === "retard" ? "clock" : latest.statut === "depart_anticipe" ? "logout" : "checkCircle"} size={18} />
                  <strong>{mobileAttendanceLabel(latest.statut, Boolean(latest.heure_pointage_fin), Boolean(latest.appel_valide))}</strong>
                </div>
              </>
            ) : (
              <p className="student-mobile-empty">Les séances apparaîtront ici après la validation de l’appel.</p>
            )}
          </div>
        </section>
      )}
      <div className="page-heading student-page-heading">
        <div>
          <p className="eyebrow">Espace étudiant</p>
          <h1>Bonjour{student?.prenom ? `, ${student.prenom}` : ""}</h1>
          <p className="page-description">
            Retrouvez vos indicateurs d’assiduité et le suivi de vos séances.
            {student?.groupe_nom ? ` · Groupe ${student.groupe_nom}` : ""}
          </p>
        </div>
        <button type="button" className="button button-primary" onClick={() => setQrOpen(true)}>
          <Icon name="scan" size={17} />Afficher ma carte QR
        </button>
      </div>

      <ErrorMessage message={error} onRetry={load} />
      <div className="student-dashboard-content">
        {loading ? <LoadingRows count={4} /> : student && (
          <>
          <section className="student-kpi-grid" aria-label="Résumé de l’assiduité">
            {metrics.map((metric) => (
              <article className={`student-kpi-card tone-${metric.tone}`} key={metric.label}>
                <div className="student-kpi-top">
                  <span className="student-kpi-icon"><Icon name={metric.icon} size={19} /></span>
                  <span className="student-kpi-label student-kpi-label-desktop">{metric.label}</span>
                  <span className="student-kpi-label student-kpi-label-mobile">{metric.mobileLabel}</span>
                </div>
                <strong className="student-kpi-value tabular">{Number(metric.value || 0)}</strong>
                <span className="student-kpi-note">{metric.note}</span>
              </article>
            ))}
          </section>

          <section className="student-overview-grid">
            <article className="student-latest-card">
              <div className="student-latest-content">
                <div className="student-latest-heading">
                  <span className="student-latest-icon"><Icon name="calendar" size={19} /></span>
                  <span>DERNIÈRE SÉANCE ENREGISTRÉE</span>
                </div>
                {latest ? (
                  <>
                    <p className="student-latest-date">{formatDate(latest.date_seance)}</p>
                    <h2>{latest.cours_intitule}</h2>
                    <p className="student-latest-code mono">{latest.code_cours} <span>·</span> {latest.groupe_nom || student.groupe_nom}</p>
                    <div className="student-latest-meta">
                      <span><Icon name="clock" size={15} />Début {latest.heure_pointage_debut || "—"}</span>
                      <span><Icon name="clock" size={15} />Fin {latest.heure_pointage_fin || (latest.appel_valide ? "Non enregistrée" : "En attente")}</span>
                      {latest.salle && <span><Icon name="home" size={15} />Salle {latest.salle}</span>}
                    </div>
                  </>
                ) : (
                  <div className="student-latest-empty">
                    <h2>Aucune séance validée pour le moment</h2>
                    <p>Les séances apparaîtront ici après la validation de l’appel par l’enseignant.</p>
                  </div>
                )}
              </div>
              <div className="student-latest-status">
                {latest ? (
                  <>
                    <span className={`student-status-mark status-${latest.statut}`}>
                      <Icon name={latest.statut === "absent" ? "x" : latest.statut === "retard" ? "clock" : latest.statut === "depart_anticipe" ? "logout" : "check"} size={19} />
                    </span>
                    <span><strong>{attendanceLabel(latest.statut, Boolean(latest.heure_pointage_fin))}</strong><small>{latest.heure_pointage_debut ? `Début ${latest.heure_pointage_debut}${latest.heure_pointage_fin ? ` · Fin ${latest.heure_pointage_fin}` : latest.appel_valide ? " · Fin non enregistrée" : " · En attente du pointage fin"}` : latest.statut === "absent" ? "Appel validé" : "Pointage enregistré"}</small></span>
                    {latest.statut === "present" && !latest.heure_pointage_fin
                      ? <StatusBadge status={latest.appel_valide ? "neutral" : "en_attente_fin"}>{latest.appel_valide ? "Pointage incomplet" : "En attente de fin"}</StatusBadge>
                      : <StatusBadge status={latest.statut} />}
                  </>
                ) : (
                  <><span className="student-status-mark status-present"><Icon name="check" size={19} /></span><span><strong>Votre suivi est prêt</strong><small>La prochaine séance validée sera affichée ici.</small></span></>
                )}
              </div>
            </article>

            <article className="student-rate-card">
              <div>
                <p className="eyebrow">ASSIDUITÉ</p>
                <h2>Taux de présence</h2>
              </div>
              <div className="attendance-ring" role="img" aria-label={`Taux d’assiduité : ${rate.toFixed(1)} %`}>
                <svg viewBox="0 0 120 120" aria-hidden="true">
                  <circle className="attendance-ring-track" cx="60" cy="60" r="48" />
                  <circle className="attendance-ring-value" cx="60" cy="60" r="48" style={{ strokeDasharray: `${(rate / 100) * 301.6} 301.6` }} />
                </svg>
                <span><strong className="tabular">{rate.toFixed(1)}%</strong><small>assiduité</small></span>
              </div>
              <p className="student-rate-caption">
                {Number(stats.nombre_presents || 0)} séance{Number(stats.nombre_presents || 0) === 1 ? "" : "s"} complète{Number(stats.nombre_presents || 0) === 1 ? "" : "s"} sur {Number(stats.nombre_seances || 0)}
              </p>
            </article>
          </section>

          <section className="panel student-history-panel">
            <div className="panel-toolbar student-history-toolbar">
              <div><h2>Mes dernières séances</h2><p>Dernières séances dont l’appel a été validé.</p></div>
              <Link to="/etudiant/absences" className="button button-secondary student-history-all">Voir tout<Icon name="arrowLeft" className="link-arrow-icon" /></Link>
            </div>
            {history.length === 0 ? (
              <EmptyState title="Aucune séance enregistrée" description="Votre historique apparaîtra après la validation du premier appel." />
            ) : (
              <>
                <div className="table-scroll student-history-desktop">
                  <table className="data-table student-history-table">
                    <thead><tr><th>Cours</th><th>Date</th><th>Début</th><th>Fin</th><th>Statut</th></tr></thead>
                    <tbody>{history.map((item) => (
                      <tr key={item.id}>
                        <td><strong>{item.cours_intitule}</strong><span className="cell-subtitle mono">{item.code_cours}</span></td>
                        <td className="tabular">{formatDate(item.date_seance)}</td>
                        <td className="tabular">{item.heure_pointage_debut || "—"}</td>
                        <td className="tabular">{item.heure_pointage_fin || "—"}</td>
                        <td><span className="student-history-status"><HistoryAttendanceBadge item={item} />{item.justificatif_statut && <StatusBadge status={item.justificatif_statut} />}</span></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                <div className="student-mobile-history-list">
                  {history.slice(0, 3).map((item) => (
                    <article className="student-mobile-history-item" key={item.id}>
                      <span className={`student-mobile-history-icon status-${item.statut}`}>
                        <Icon name={item.statut === "absent" ? "x" : item.statut === "retard" ? "clock" : item.statut === "depart_anticipe" ? "logout" : "checkCircle"} size={18} />
                      </span>
                      <span className="student-mobile-history-copy">
                        <strong>{formatMobileDate(item.date_seance)}</strong>
                        <small className="tabular">{item.heure_pointage_debut || "—"} – {item.heure_pointage_fin || "—"}</small>
                      </span>
                      <HistoryAttendanceBadge item={item} />
                    </article>
                  ))}
                </div>
              </>
            )}
          </section>
          {presenceError && <ErrorMessage message={presenceError} />}
          </>
        )}
      </div>

      {qrOpen && (
        <div className="qr-dialog-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setQrOpen(false);
        }}>
          <section className="qr-dialog" role="dialog" aria-modal="true" aria-labelledby="qr-dialog-title">
            <header className="qr-dialog-header">
              <div><p className="eyebrow">Carte étudiante PresenceQR</p><h2 id="qr-dialog-title">Votre carte scolaire</h2></div>
              <button type="button" className="icon-button" aria-label="Fermer" onClick={() => setQrOpen(false)}><Icon name="x" size={19} /></button>
            </header>
            {student && (
              <div className="qr-dialog-identity">
                <span className="user-avatar">{`${student.prenom?.[0] || ""}${student.nom?.[0] || ""}`.toUpperCase()}</span>
                <span className="qr-dialog-student-details">
                  <strong>{student.prenom} {student.nom}</strong>
                  <small>Classe · {student.groupe_nom}</small>
                  <small className="mono">Matricule · {student.numero_etudiant}</small>
                </span>
                <StatusBadge status={student.actif ? "actif" : "desactive"} />
              </div>
            )}
            {qrToken ? (
              <div className="qr-dialog-code"><QRCodeSVG value={qrToken} size={220} level="M" title="QR code étudiant temporaire" bgColor="#ffffff" fgColor="#102451" /></div>
            ) : <div className="qr-dialog-loading">{qrError ? <ErrorMessage message={qrError} onRetry={refreshQr} /> : "Chargement du QR code…"}</div>}
            <p className="qr-dialog-instruction">Présentez ce code à l’enseignant pour faire enregistrer votre présence.</p>
            {qrToken && (
              <div className="qr-token-status" role="timer" aria-label={`Renouvellement du QR code dans ${Math.ceil(qrRemainingMs / 1000)} secondes`}>
                <div className="qr-token-progress" role="progressbar" aria-label="Durée de validité du QR code" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round((qrRemainingMs / 30_000) * 100)}>
                  <span style={{ width: `${Math.min(100, Math.max(0, (qrRemainingMs / 30_000) * 100))}%` }} />
                </div>
                <small><Icon name="refresh" size={13} />{qrRemainingMs > 0 ? `Nouveau code dans ${Math.ceil(qrRemainingMs / 1000)} s` : "Renouvellement du code…"}</small>
              </div>
            )}
            {presence && (
              <div className={`qr-dialog-presence presence-${presence.statut}`} aria-live="polite">
                <Icon name={presence.statut === "retard" ? "clock" : presence.statut === "depart_anticipe" ? "logout" : "checkCircle"} size={17} />
                <span><strong>{attendanceLabel(presence.statut)}</strong><small>{presence.cours_intitule} · Début {presence.heure_debut || "—"}{presence.heure_fin ? ` · Fin ${presence.heure_fin}` : ""}</small></span>
              </div>
            )}
            <div className="qr-dialog-actions"><button type="button" className="button button-secondary" onClick={() => setQrOpen(false)}>Fermer</button></div>
          </section>
        </div>
      )}
    </main>
  );
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
    .format(new Date(`${String(value).slice(0, 10)}T12:00:00`));
}

function attendanceLabel(status, complete = false) {
  return {
    present: complete ? "Présence complète enregistrée" : "Présence enregistrée",
    retard: "Arrivée tardive enregistrée",
    depart_anticipe: "Départ anticipé enregistré",
    absent: "Absence enregistrée",
  }[status] || "Pointage enregistré";
}

function formatMobileDate(value) {
  if (!value) return "DATE À VENIR";
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" })
    .format(new Date(`${String(value).slice(0, 10)}T12:00:00`))
    .toLocaleUpperCase("fr-FR");
}

function mobileAttendanceLabel(status, hasEnd, appelValide) {
  return {
    present: hasEnd ? "Présent" : appelValide ? "Pointage incomplet" : "En attente de fin",
    retard: "Arrivée tardive",
    depart_anticipe: "Départ anticipé",
    absent: "Absent",
  }[status] || "Pointage enregistré";
}

function HistoryAttendanceBadge({ item }) {
  if (item.statut === "present" && !item.heure_pointage_fin) {
    return item.appel_valide
      ? <StatusBadge status="neutral">Pointage incomplet</StatusBadge>
      : <StatusBadge status="en_attente_fin" />;
  }
  return <StatusBadge status={item.statut} />;
}
