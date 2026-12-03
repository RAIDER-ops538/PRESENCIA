import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import { downloadCsv } from "../csv.js";
import TableauPresences from "../components/TableauPresences.jsx";
import Icon from "../components/Icon.jsx";
import { EmptyState, ErrorMessage, LoadingRows, ToastMessage } from "../components/PageState.jsx";

const QrCamera = lazy(() => import("../components/QrCamera.jsx"));

export default function FeuilleAppel() {
  const { id } = useParams();
  const [rows, setRows] = useState([]);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [scanMode, setScanMode] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState("");
  const [soundError, setSoundError] = useState("");
  const [mobileView, setMobileView] = useState("scanner");
  const [lastScan, setLastScan] = useState(null);
  const scanLock = useRef(false);
  const scanInput = useRef(null);
  const audioContext = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setScanMode(false);
    setCameraOpen(false);
    setLastScan(null);
    try {
      const result = await api(`/seances/${id}/etudiants`);
      const students = Array.isArray(result) ? result : result.etudiants || [];
      setRows(students.map((student) => ({
        ...student,
        initialStatut: Boolean(student.statut),
        scanned: ["present", "retard"].includes(student.statut),
        statut: student.statut || "present",
      })));
      setSession(result.seance || null);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => rows.reduce((acc, row) => {
    acc[row.statut] += 1;
    return acc;
  }, { present: 0, retard: 0, absent: 0 }), [rows]);

  function changeStatus(studentId, statut) {
    setRows((current) => current.map((row) =>
      (row.etudiant_id || row.id) === studentId ? { ...row, statut, manualStatus: true } : row,
    ));
    setNotice("");
  }

  async function prepareScanAudio() {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) {
      setSoundError("Le retour sonore n’est pas disponible; le résultat reste visible à l’écran.");
      return;
    }

    try {
      const context = audioContext.current || new AudioContextClass();
      await context.resume();
      audioContext.current = context;
      setSoundError("");
    } catch {
      setSoundError("Le retour sonore n’est pas disponible; le résultat reste visible à l’écran.");
    }
  }

  function playScanTone() {
    const context = audioContext.current;
    if (!context || context.state !== "running") return;

    try {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const start = context.currentTime;
      oscillator.frequency.setValueAtTime(880, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.17);
    } catch {
      setSoundError("Le retour sonore n’est pas disponible; le résultat reste visible à l’écran.");
    }
  }

  async function toggleScanMode() {
    if (!scanMode) {
      if (session?.appel_valide) return;
      setRows((current) => current.map((row) => ({
        ...row,
        statut: row.initialStatut || row.manualStatus || row.scanned ? row.statut : "absent",
      })));
      setScanMode(true);
      setMobileView("scanner");
      setNotice("");
      setScanError("");
      await prepareScanAudio();
      return;
    }
    setCameraOpen(false);
    setScanMode(false);
    setScanError("");
    setSoundError("");
  }

  const scanStudent = useCallback(async (code, fromQr = false) => {
    const studentNumber = String(code || "").trim();
    if (!studentNumber || scanLock.current) return;

    scanLock.current = true;
    setScanBusy(true);
    setScanError("");
    try {
      const result = await api(`/seances/${id}/scanner`, {
        method: "POST",
        body: JSON.stringify(fromQr ? { jeton: studentNumber } : { numero_etudiant: studentNumber }),
      });
      const alreadyScanned = result.deja_scanne ?? result.deja_scane;
      setRows((current) => current.map((row) =>
        row.etudiant_id === result.etudiant.etudiant_id
          ? { ...row, statut: result.statut, scanned: true }
          : row,
      ));
      setLastScan({
        nom: `${result.etudiant.prenom} ${result.etudiant.nom}`,
        numero: result.etudiant.numero_etudiant,
        statut: result.statut,
        heure: result.heure_scan,
        dejaScanne: alreadyScanned,
      });
      setNotice(alreadyScanned
        ? `Déjà marqué ${scanStatusLabel(result.statut)} à ${result.heure_scan}.`
        : "");
      playScanTone();
      setManualCode("");
    } catch (requestError) {
      setScanError(requestError.message);
    } finally {
      scanLock.current = false;
      setScanBusy(false);
      scanInput.current?.focus();
    }
  }, [id]);

  const handleQrScan = useCallback((code) => scanStudent(code, true), [scanStudent]);

  function submitManualScan(event) {
    event.preventDefault();
    scanStudent(manualCode);
  }

  function exportCsv() {
    downloadCsv(`appel-seance-${id}.csv`, [
      "Étudiant", "Numéro étudiant", "Statut de présence", "Statut du justificatif",
      "Cours", "Groupe", "Date de séance", "Heure de début", "Heure de fin", "Salle",
    ], rows.map((row) => [
      `${row.prenom} ${row.nom}`,
      row.numero_etudiant,
      row.statut,
      row.justificatif_statut,
      session?.intitule,
      session?.groupe_nom,
      session?.date_seance,
      session?.heure_debut,
      session?.heure_fin,
      session?.salle,
    ]));
  }

  async function validateCall() {
    setSaving(true);
    setCameraOpen(false);
    setError("");
    setNotice("");
    try {
      await api(`/seances/${id}/appel`, {
        method: "POST",
        body: JSON.stringify({ presences: rows.map(({ etudiant_id, id: studentId, statut }) => ({ etudiant_id: etudiant_id || studentId, statut })) }),
      });
      setNotice("L’appel a été enregistré. Les étudiants absents ont été notifiés.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="page-shell">
      <Link to="/enseignant/cours" className="back-link"><Icon name="arrowLeft" />Retour aux cours</Link>
      <div className="page-heading call-heading">
        <div>
          <p className="eyebrow">Feuille d’appel</p>
          <h1>{session?.intitule || session?.cours_intitule || "Séance"}</h1>
          <p className="page-description">
            {[session?.groupe_nom, formatDate(session?.date_seance), session?.salle].filter(Boolean).join(" · ") || "Sélectionnez le statut de chaque étudiant."}
          </p>
        </div>
        <div className="attendance-summary tabular">
          <span className="attendance-metric metric-present"><Icon name="checkCircle" /><strong>{counts.present}</strong> Présents</span>
          <span className="attendance-metric metric-late"><Icon name="clock" /><strong>{counts.retard}</strong> Retards</span>
          <span className="attendance-metric metric-absent"><Icon name="x" /><strong>{counts.absent}</strong> Absents</span>
        </div>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      <ToastMessage message={notice} />
      {loading ? <LoadingRows count={8} /> : rows.length === 0 ? (
        <EmptyState title="Aucun étudiant dans ce groupe" description="Vérifiez que le groupe est bien associé à cette séance." />
      ) : (
        <section className="panel">
          <div className="panel-toolbar attendance-toolbar">
            <div>
              <h2>Étudiants inscrits</h2>
              <p>{rows.length} étudiant{rows.length > 1 ? "s" : ""} · {scanMode ? "scannez les cartes ou ajustez les statuts" : "sélectionnez un statut par ligne"}</p>
            </div>
            <div className="attendance-actions">
              <button type="button" className="button button-secondary" disabled={!rows.length} onClick={exportCsv}><Icon name="download" />Exporter (CSV)</button>
              <button type="button" className="button button-secondary" disabled={!rows.length} onClick={() => window.print()}><Icon name="printer" />Imprimer / PDF</button>
              <button
                type="button"
                className="button button-secondary"
                disabled={saving || (!scanMode && session?.appel_valide)}
                onClick={toggleScanMode}
              >
                {scanMode ? "Quitter le mode scan" : session?.appel_valide ? "Appel clôturé" : <><Icon name="scan" />Scanner les cartes</>}
              </button>
              <button type="button" className={`button button-primary ${saving ? "is-loading" : ""}`} disabled={saving} onClick={validateCall} aria-busy={saving}>
                <><Icon name="check" />Clôturer et valider l’appel</>
              </button>
            </div>
          </div>
          {scanMode && (
            <>
              <div className="mobile-call-tabs" role="tablist" aria-label="Affichage de l’appel">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileView === "scanner"}
                  className={mobileView === "scanner" ? "active" : ""}
                  onClick={() => setMobileView("scanner")}
                >
                  <><Icon name="scan" />Scanner</>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileView === "liste"}
                  className={mobileView === "liste" ? "active" : ""}
                  onClick={() => setMobileView("liste")}
                >
                  Liste · {rows.length}
                </button>
              </div>
              <div className={`call-split-view mobile-view-${mobileView}`}>
                <section className="scan-panel" aria-label="Pointage par QR code">
                  <div className="scan-panel-heading">
                    <div>
                      <h3>Scanner les cartes</h3>
                      <p>Les étudiants non scannés restent absents. Vous pouvez corriger leur statut avant validation.</p>
                    </div>
                    <span className="badge badge-neutral">{rows.filter((row) => row.scanned).length} scanné{rows.filter((row) => row.scanned).length === 1 ? "" : "s"}</span>
                  </div>
                  <div className="scan-layout">
                    {cameraOpen ? (
                      <Suspense fallback={<div className="scan-camera-placeholder"><span>Chargement du scanner…</span></div>}>
                        <QrCamera onCode={handleQrScan} />
                      </Suspense>
                    ) : (
                      <div className="scan-camera-placeholder">
                        <span className="scan-placeholder-reticle" aria-hidden="true" />
                        <span>Activez la caméra pour démarrer</span>
                      </div>
                    )}
                    <div className="scan-controls">
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={scanBusy || saving}
                        onClick={() => setCameraOpen((open) => !open)}
                      >
                        {cameraOpen ? "Fermer la caméra" : <><Icon name="camera" />Activer la caméra</>}
                      </button>
                      <form className="scan-entry" onSubmit={submitManualScan}>
                        <label className="field">
                          <span>Numéro étudiant</span>
                          <input
                            ref={scanInput}
                            autoFocus
                            autoComplete="off"
                            maxLength={50}
                            value={manualCode}
                            onChange={(event) => setManualCode(event.target.value)}
                            placeholder="Saisir ou scanner le numéro"
                            disabled={scanBusy || saving}
                          />
                        </label>
                        <button className={`button button-primary ${scanBusy ? "is-loading" : ""}`} type="submit" disabled={scanBusy || saving || !manualCode.trim()}>
                          {scanBusy ? "Vérification…" : "Pointer"}
                        </button>
                      </form>
                      {scanError && <p className="scan-error" role="alert">{scanError}</p>}
                      {soundError && <p className="scan-error" role="status">{soundError}</p>}
                      <p className="muted scan-help">Le QR de Ma carte se renouvelle toutes les 30 secondes. Un lecteur USB peut aussi saisir le numéro étudiant dans ce champ.</p>
                      {lastScan && (
                        <div className={`scan-result scan-result-${lastScan.statut}`} role="status">
                          <Icon name="checkCircle" size={18} className="scan-result-check" />
                          <div>
                            <strong>{lastScan.nom}</strong>
                            <span className="mono">{lastScan.numero}</span>
                          </div>
                          <span className="scan-result-time">
                            {lastScan.dejaScanne
                              ? `Déjà marqué ${scanStatusLabel(lastScan.statut)} · ${lastScan.heure}`
                              : lastScan.heure}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
                <section className="roster-panel" aria-label="Liste des étudiants">
                  <div className="roster-panel-heading">
                    <h3>Étudiants</h3>
                    <span>{rows.length} inscrits</span>
                  </div>
                  <TableauPresences rows={rows} onStatusChange={changeStatus} />
                </section>
              </div>
            </>
          )}
          {!scanMode && (
            <TableauPresences rows={rows} onStatusChange={changeStatus} />
          )}
        </section>
      )}
    </main>
  );
}

function formatDate(value) {
  return value ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date(`${String(value).slice(0, 10)}T12:00:00`)) : "";
}

function scanStatusLabel(status) {
  return status === "retard" ? "en retard" : status === "absent" ? "absent" : "présent";
}
