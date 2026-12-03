import { useCallback, useEffect, useState } from "react";
import { api, toQueryString } from "../api.js";
import ModalJustificatif from "../components/ModalJustificatif.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import Icon from "../components/Icon.jsx";
import { EmptyState, ErrorMessage, LoadingRows } from "../components/PageState.jsx";

export default function EtudiantAbsences() {
  const [rows, setRows] = useState([]);
  const [courses, setCourses] = useState([]);
  const [filters, setFilters] = useState({ cours_id: "", date_debut: "", date_fin: "" });
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api(`/etudiants/moi/absences${toQueryString(filters)}`);
      const absences = Array.isArray(result) ? result : result.absences || [];
      setRows(absences);
      setCourses((current) => {
        const available = new Map(current.map((course) => [course.id, course.title]));
        absences.forEach((row) => {
          if (row.cours_id && row.cours_intitule) available.set(String(row.cours_id), row.cours_intitule);
        });
        return Array.from(available, ([id, title]) => ({ id, title }));
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  return (
    <main className="page-shell">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Espace étudiant</p>
          <h1>Mes absences</h1>
          <p className="page-description">Consultez votre historique et transmettez les pièces justificatives nécessaires.</p>
        </div>
      </div>
      <section className="filter-bar panel">
        <label className="field">
          <span>Cours</span>
          <select value={filters.cours_id} onChange={(event) => setFilters({ ...filters, cours_id: event.target.value })}>
            <option value="">Tous les cours</option>
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Date de début</span>
          <input type="date" value={filters.date_debut} onChange={(event) => setFilters({ ...filters, date_debut: event.target.value })} />
        </label>
        <label className="field">
          <span>Date de fin</span>
          <input type="date" value={filters.date_fin} onChange={(event) => setFilters({ ...filters, date_fin: event.target.value })} />
        </label>
        <button className="button button-secondary" onClick={load} disabled={loading}>Appliquer les filtres</button>
      </section>
      <ErrorMessage message={error} onRetry={load} />
      <section className="panel">
        <div className="panel-toolbar">
          <div><h2>Historique</h2><p>Absences et retards enregistrés</p></div>
          <span className="result-count tabular"><Icon name="file" />{rows.length} résultat{rows.length > 1 ? "s" : ""}</span>
        </div>
        {loading ? <LoadingRows /> : rows.length === 0 ? (
          <EmptyState title="Aucune absence enregistrée sur cette période" description="Essayez d’élargir les dates ou de sélectionner tous les cours." />
        ) : (
          <div className="table-scroll">
            <table className="data-table student-absence-table">
              <thead><tr><th>Cours</th><th>Séance</th><th>Statut présence</th><th>Statut justificatif</th><th>Date de dépôt</th><th>Date de décision</th><th>Commentaire administratif</th><th>Action</th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td><strong>{row.cours_intitule || row.code_cours}</strong><span className="cell-subtitle">{row.code_cours}</span></td>
                    <td className="tabular">{formatDate(row.date_seance)}<span className="cell-subtitle">{formatTime(row.heure_debut)} – {formatTime(row.heure_fin)}</span></td>
                    <td><StatusBadge status={row.statut} /></td>
                    <td>{row.justificatif_statut
                      ? <StatusBadge status={row.justificatif_statut} />
                      : <StatusBadge status="neutral">Non justifié</StatusBadge>}</td>
                    <td className="tabular">{formatDateTime(row.justificatif_date_depot)}</td>
                    <td className="tabular">{formatDateTime(row.justificatif_date_decision)}</td>
                    <td>{row.justificatif_commentaire || <span className="muted">—</span>}</td>
                    <td className="table-action">
                      {row.statut === "absent" && !row.justificatif_id && (
                        <button className="button button-secondary button-small" onClick={() => setSelected(row)}><Icon name="upload" />Déposer un justificatif</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {selected && <ModalJustificatif presence={selected} onClose={() => setSelected(null)} onSubmitted={load} />}
    </main>
  );
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(`${String(value).slice(0, 10)}T12:00:00`));
}

function formatTime(value) {
  return value ? String(value).slice(0, 5) : "—";
}

function formatDateTime(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
