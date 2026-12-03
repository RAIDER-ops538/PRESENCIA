import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { downloadCsv } from "../csv.js";
import Icon from "../components/Icon.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { EmptyState, ErrorMessage, LoadingRows } from "../components/PageState.jsx";

export default function AdminDashboard() {
  const [stats, setStats] = useState([]);
  const [summary, setSummary] = useState(null);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [matrix, setMatrix] = useState(null);
  const [matrixFilter, setMatrixFilter] = useState("all");
  const [matrixPage, setMatrixPage] = useState(1);
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [matrixError, setMatrixError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/statistiques/presence");
      const courseStats = Array.isArray(result) ? result : result.statistiques || [];
      setStats(courseStats);
      setSummary(result.resume || null);
      setSelectedCourseId((current) => current || String(courseStats[0]?.cours_id || ""));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!selectedCourseId) {
      setMatrix(null);
      return undefined;
    }
    let active = true;
    setMatrixLoading(true);
    setMatrixError("");
    api(`/statistiques/matrice?cours_id=${encodeURIComponent(selectedCourseId)}`)
      .then((result) => {
        if (active) setMatrix(result);
      })
      .catch((requestError) => {
        if (active) {
          setMatrix(null);
          setMatrixError(requestError.message);
        }
      })
      .finally(() => {
        if (active) setMatrixLoading(false);
      });
    return () => { active = false; };
  }, [selectedCourseId]);

  function exportCsv() {
    const exportDate = new Date().toISOString().slice(0, 10);
    downloadCsv(`presenceqr-bilan-assiduite-${exportDate}.csv`, [
      "Cours", "Code du cours", "Groupe", "Enseignant", "Séances validées",
      "Présences enregistrées", "Départs anticipés", "Retards", "Absences justifiées", "Absences à régulariser", "Assiduité (%)",
    ], stats.map((item) => [
      item.intitule || item.cours,
      item.code,
      item.groupe_nom,
      [item.enseignant_prenom, item.enseignant_nom].filter(Boolean).join(" "),
      item.nombre_seances,
      item.nombre_presents,
      item.nombre_depart_anticipes,
      item.nombre_retards,
      item.nombre_absences_justifiees,
      item.nombre_absences_injustifiees,
      item.taux_assiduite,
    ]));
  }

  const globalRate = Number(summary?.taux_assiduite_global ?? summary?.taux_presence_global ?? 0);
  const pending = Number(summary?.justificatifs_en_attente || 0);
  const reportGeneratedAt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" }).format(new Date());
  const courseOptions = stats.map((item) => ({
    value: String(item.cours_id),
    label: [item.intitule, item.code].filter(Boolean).join(" · "),
  }));
  const statusOptions = [
    { value: "all", label: "Tous" },
    { value: "present", label: "Présent" },
    { value: "depart_anticipe", label: "Départ anticipé" },
    { value: "retard", label: "Retard" },
    { value: "absent", label: "Absent" },
  ];
  const selectedCourse = stats.find((item) => String(item.cours_id) === selectedCourseId);
  const selectedStatus = statusOptions.find((option) => option.value === matrixFilter);
  const pageSize = 7;
  const filteredStudents = (matrix?.etudiants || []).filter((student) => {
    if (matrixFilter === "all") return true;
    return Object.values(student.presences).some((presence) => presence.statut === matrixFilter);
  });
  const pageCount = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const visibleStudents = filteredStudents.slice((matrixPage - 1) * pageSize, matrixPage * pageSize);

  return (
    <main className="page-shell admin-dashboard">
      <div className="print-report-header">
        <div>
          <strong>PresenceQR</strong>
          <span>Rapport d’assiduité · Administration</span>
        </div>
        <div className="print-report-meta">
          <span>{selectedCourse?.intitule || "Tous les cours"} · Statut : {selectedStatus?.label || "Tous"}</span>
          <time>{reportGeneratedAt}</time>
        </div>
      </div>
      <div className="page-heading admin-page-heading">
        <div>
          <p className="eyebrow">Centre de pilotage</p>
          <h1>Vue d’ensemble</h1>
          <p className="page-description">Suivez l’assiduité et accédez rapidement aux opérations de gestion.</p>
        </div>
        <div className="admin-heading-actions">
          <span className="admin-live-state"><span />Données à jour</span>
          <button className="button button-secondary" onClick={load} disabled={loading}><Icon name="refresh" />Actualiser</button>
        </div>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      {loading ? <LoadingRows count={3} /> : (
        <>
          <div className="kpi-grid admin-kpi-grid">
            <Kpi tone="blue" icon="users" label="Étudiants actifs" value={String(summary?.nombre_etudiants || 0)} note="Effectif inscrit" />
            <Kpi tone="green" icon="scan" label="Pointages de début" value={String(summary?.pointages_debut || 0)} note="Sur les appels validés" />
            <Kpi tone="cyan" icon="clock" label="Pointages de fin" value={String(summary?.pointages_fin || 0)} note="Fin de séance enregistrée" />
            <Kpi tone="purple" icon="logout" label="Départs anticipés" value={String(summary?.departs_anticipes || 0)} note="Départ avant l’horaire prévu" />
          </div>
          <div className="admin-summary-strip">
            <span><Icon name="activity" size={16} /><strong>{globalRate.toFixed(1)} %</strong> d’assiduité réelle</span>
            <span><Icon name="file" size={16} /><strong>{pending}</strong> justificatif{pending === 1 ? "" : "s"} en attente</span>
            <span><Icon name="book" size={16} /><strong>{stats.length}</strong> cours suivis</span>
          </div>

          <section className="admin-shortcuts" aria-label="Accès rapides">
            <Link to="/admin/justificatifs" className="admin-shortcut shortcut-orange">
              <span className="admin-shortcut-icon"><Icon name="file" size={20} /></span>
              <span><strong>Examiner les justificatifs</strong><small>{pending} dossier{pending === 1 ? "" : "s"} en attente</small></span>
              <Icon name="arrowLeft" size={17} className="shortcut-arrow" />
            </Link>
            <Link to="/admin/pedagogie" className="admin-shortcut shortcut-blue">
              <span className="admin-shortcut-icon"><Icon name="calendar" size={20} /></span>
              <span><strong>Gérer la pédagogie</strong><small>Groupes, cours et séances</small></span>
              <Icon name="arrowLeft" size={17} className="shortcut-arrow" />
            </Link>
            <Link to="/admin/utilisateurs" className="admin-shortcut shortcut-cyan">
              <span className="admin-shortcut-icon"><Icon name="users" size={20} /></span>
              <span><strong>Gérer les utilisateurs</strong><small>Comptes et accès par rôle</small></span>
              <Icon name="arrowLeft" size={17} className="shortcut-arrow" />
            </Link>
            <button type="button" className="admin-shortcut shortcut-green" onClick={exportCsv} disabled={!stats.length}>
              <span className="admin-shortcut-icon"><Icon name="download" size={20} /></span>
              <span><strong>Exporter les présences</strong><small>Télécharger en CSV</small></span>
              <Icon name="arrowLeft" size={17} className="shortcut-arrow" />
            </button>
          </section>

          <section className="panel admin-stats-panel">
            <div className="panel-toolbar">
              <div><h2>Assiduité par cours</h2><p>Indicateurs distincts calculés sur les appels validés</p></div>
              <div className="export-actions">
                <button className="button button-secondary" disabled={!stats.length} onClick={exportCsv}><Icon name="download" />Exporter (CSV)</button>
                <button className="button button-secondary" disabled={!stats.length} onClick={() => window.print()}><Icon name="printer" />Imprimer / PDF</button>
              </div>
            </div>
            {stats.length === 0 ? (
              <EmptyState title="Aucune statistique disponible" description="Les indicateurs apparaîtront dès que des appels auront été enregistrés." />
            ) : (
              <div className="table-scroll">
                <table className="data-table admin-attendance-table">
                  <thead><tr><th>Cours</th><th>Enseignant</th><th>Séances</th><th>Présences</th><th>Départs anticipés</th><th>Retards</th><th>Abs. justifiées</th><th>Abs. à régulariser</th><th>Assiduité</th></tr></thead>
                  <tbody>{stats.map((item) => {
                    const courseRate = Math.min(100, Math.max(0, Number(item.taux_assiduite ?? item.taux_presence ?? 0)));
                    return (
                      <tr key={item.cours_id || item.code}>
                        <td><strong>{item.intitule || item.cours}</strong><span className="cell-subtitle">{item.groupe_nom || "—"} <span className="mono">{item.code}</span></span></td>
                        <td><span className="admin-teacher-name">{[item.enseignant_prenom, item.enseignant_nom].filter(Boolean).join(" ") || "—"}</span></td>
                        <td className="tabular">{item.nombre_seances ?? "—"}</td>
                        <td className="tabular">{item.nombre_presents ?? "—"}</td>
                        <td className="tabular">{item.nombre_depart_anticipes ?? 0}</td>
                        <td className="tabular">{item.nombre_retards ?? 0}</td>
                        <td className="tabular">{item.nombre_absences_justifiees ?? 0}</td>
                        <td className="tabular">{item.nombre_absences_injustifiees ?? item.nombre_absences ?? 0}</td>
                        <td>
                          <div className="admin-rate-cell">
                            <strong className="tabular">{courseRate.toFixed(1)} %</strong>
                            <span className="admin-rate-track" role="progressbar" aria-label={`Assiduité pour ${item.intitule || item.cours}`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={courseRate}>
                              <span style={{ width: `${courseRate}%` }} />
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel admin-matrix-panel">
            <div className="panel-toolbar admin-matrix-toolbar">
              <div><h2>Présences par séance</h2><p>{matrix?.cours?.groupe_nom || "Vue par étudiant"} · six derniers appels validés</p></div>
              <div className="matrix-filters">
                <div className="field admin-filter-field">
                  <span>Cours</span>
                  <FilterSelect label="Cours" value={selectedCourseId} options={courseOptions} onChange={(value) => {
                    setSelectedCourseId(value);
                    setMatrixPage(1);
                  }} />
                </div>
                <div className="field admin-filter-field">
                  <span>Statut</span>
                  <FilterSelect label="Statut" value={matrixFilter} options={statusOptions} onChange={(value) => {
                    setMatrixFilter(value);
                    setMatrixPage(1);
                  }} />
                </div>
              </div>
            </div>
            <ErrorMessage message={matrixError} />
            {matrixLoading ? <LoadingRows count={4} /> : !matrix?.seances?.length ? (
              <EmptyState title="Aucun appel validé" description="La matrice sera renseignée après la validation d’une feuille d’appel." />
            ) : visibleStudents.length === 0 ? (
              <EmptyState title="Aucun étudiant pour ce filtre" description="Modifiez le statut sélectionné pour afficher d’autres étudiants." />
            ) : (
              <>
                <div className="table-scroll">
                  <table className="data-table attendance-matrix-table">
                    <thead><tr><th>Étudiant</th><th>Matricule</th>{matrix.seances.map((session) => <th key={session.id} className="matrix-session-heading">{formatShortDate(session.date_seance)}<span>{formatShortTime(session.heure_debut)}</span></th>)}</tr></thead>
                    <tbody className="screen-matrix-rows"><MatrixRows students={visibleStudents} sessions={matrix.seances} /></tbody>
                    <tbody className="print-matrix-rows"><MatrixRows students={filteredStudents} sessions={matrix.seances} /></tbody>
                  </table>
                </div>
                <footer className="matrix-pagination">
                  <span>{visibleStudents.length} étudiant{visibleStudents.length === 1 ? "" : "s"} affiché{visibleStudents.length === 1 ? "" : "s"} sur {filteredStudents.length}</span>
                  <div>
                    <button type="button" className="button button-secondary button-small" disabled={matrixPage <= 1} onClick={() => setMatrixPage((page) => page - 1)}>Précédent</button>
                    <span className="tabular">Page {matrixPage} / {pageCount}</span>
                    <button type="button" className="button button-secondary button-small" disabled={matrixPage >= pageCount} onClick={() => setMatrixPage((page) => page + 1)}>Suivant</button>
                  </div>
                </footer>
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function MatrixRows({ students, sessions }) {
  return students.map((student) => (
    <tr key={student.etudiant_id}>
      <td><strong>{student.prenom} {student.nom}</strong></td>
      <td className="mono">{student.numero_etudiant}</td>
      {sessions.map((session) => {
        const attendance = student.presences[session.id];
        return (
          <td key={session.id} className="matrix-attendance-cell">
            {attendance ? (
              <>
                <StatusBadge status={attendance.statut} />
                {attendance.justificatif_statut === "accepte" && <StatusBadge status="accepte">Justifiée</StatusBadge>}
                {(attendance.heure_debut || attendance.heure_fin) && <small className="matrix-times">{attendance.heure_debut || "—"}–{attendance.heure_fin || "—"}</small>}
              </>
            ) : <span className="matrix-empty-cell">—</span>}
          </td>
        );
      })}
    </tr>
  ));
}

function FilterSelect({ label, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const pickerRef = useRef(null);
  const listId = useId();
  const selectedIndex = options.findIndex((option) => option.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;
  const activeOption = options[activeIndex];

  useEffect(() => {
    if (!open) return undefined;
    function closeOutside(event) {
      if (!pickerRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function choose(option) {
    onChange(option.value);
    setOpen(false);
  }

  function handleKeyDown(event) {
    if (!options.length) return;
    const lastIndex = options.length - 1;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      if (!open) {
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : direction > 0 ? 0 : lastIndex);
        setOpen(true);
      } else {
        setActiveIndex((index) => (index + direction + options.length) % options.length);
      }
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setActiveIndex(event.key === "Home" ? 0 : lastIndex);
      setOpen(true);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open && activeOption) {
        choose(activeOption);
      } else {
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
        setOpen(true);
      }
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Tab" && open) {
      setOpen(false);
    }
  }

  return (
    <div className={`admin-filter-picker${open ? " is-open" : ""}`} ref={pickerRef}>
      <button
        type="button"
        className="admin-filter-trigger"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && activeOption ? `${listId}-option-${activeIndex}` : undefined}
        disabled={!options.length}
        onClick={() => {
          setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
          setOpen((current) => !current);
        }}
        onKeyDown={handleKeyDown}
      >
        <span>{selectedOption?.label || `Choisir ${label.toLocaleLowerCase("fr-FR")}`}</span>
        <Icon name="chevronDown" size={16} className="admin-filter-chevron" />
      </button>
      {open && (
        <div className="admin-filter-menu" id={listId} role="listbox" aria-label={label}>
          {options.map((option, index) => (
            <div
              key={option.value}
              id={`${listId}-option-${index}`}
              className={`admin-filter-option${option.value === value ? " selected" : ""}${activeIndex === index ? " active" : ""}`}
              role="option"
              aria-selected={option.value === value}
              onPointerMove={() => setActiveIndex(index)}
              onClick={() => choose(option)}
            >
              <span>{option.label}</span>
              {option.value === value && <Icon name="check" size={16} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Kpi({ icon, label, value, note, tone }) {
  return (
    <section className={`panel kpi-card admin-kpi tone-${tone}`}>
      <div className="kpi-topline">
        <p>{label}</p>
        <span className="kpi-icon"><Icon name={icon} size={17} /></span>
      </div>
      <strong className="kpi-value tabular">{value}</strong>
      <span>{note}</span>
    </section>
  );
}

function formatShortDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" })
    .format(new Date(`${String(value).slice(0, 10)}T12:00:00`));
}

function formatShortTime(value) {
  return value ? String(value).slice(0, 5) : "";
}
