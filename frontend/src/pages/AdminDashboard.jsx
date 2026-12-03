import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { downloadCsv } from "../csv.js";
import Icon from "../components/Icon.jsx";
import { EmptyState, ErrorMessage, LoadingRows } from "../components/PageState.jsx";

export default function AdminDashboard() {
  const [stats, setStats] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/statistiques/presence");
      setStats(Array.isArray(result) ? result : result.statistiques || []);
      setSummary(result.resume || null);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function exportCsv() {
    downloadCsv("bilan-assiduite-cours.csv", [
      "Cours", "Code", "Groupe", "Enseignant", "Séances",
      "Présences", "Retards", "Absences justifiées", "Absences injustifiées", "Taux d’assiduité (%)",
    ], stats.map((item) => [
      item.intitule,
      item.code,
      item.groupe_nom,
      [item.enseignant_prenom, item.enseignant_nom].filter(Boolean).join(" "),
      item.nombre_seances,
      item.nombre_presents,
      item.nombre_retards,
      item.nombre_absences_justifiees,
      item.nombre_absences_injustifiees,
      item.taux_assiduite,
    ]));
  }

  return (
    <main className="page-shell">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Vue d’ensemble</h1>
          <p className="page-description">Indicateurs de suivi des présences par cours.</p>
        </div>
        <button className="button button-secondary" onClick={load} disabled={loading}><Icon name="refresh" />Actualiser</button>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      {loading ? <LoadingRows count={3} /> : (
        <>
          <div className="kpi-grid">
            <Kpi icon="activity" label="Taux d’assiduité global" value={`${Number(summary?.taux_assiduite_global ?? summary?.taux_presence_global ?? 0).toFixed(1)} %`} note="Absences justifiées exclues" />
            <Kpi icon="file" label="Justificatifs en attente" value={String(summary?.justificatifs_en_attente || 0)} note="À examiner" />
            <Kpi icon="users" label="Effectifs actifs" value={String(summary?.effectifs_actifs || 0)} note="Comptes actuellement actifs" />
          </div>
          <section className="panel">
            <div className="panel-toolbar">
              <div><h2>Présence par cours</h2><p>Indicateurs calculés à partir des appels validés</p></div>
              <div className="export-actions">
                <button className="button button-secondary" disabled={!stats.length} onClick={exportCsv}><Icon name="download" />Exporter (CSV)</button>
                <button className="button button-secondary" disabled={!stats.length} onClick={() => window.print()}><Icon name="printer" />Imprimer / PDF</button>
              </div>
            </div>
            {stats.length === 0 ? (
              <EmptyState title="Aucune statistique disponible" description="Les indicateurs apparaîtront dès que des appels auront été enregistrés." />
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Cours</th><th>Enseignant</th><th>Séances</th><th>Présences</th><th>Retards</th><th>Absences justifiées</th><th>Absences injustifiées</th><th>Assiduité</th></tr></thead>
                  <tbody>{stats.map((item) => (
                    <tr key={item.cours_id || item.code}>
                      <td><strong>{item.intitule || item.cours}</strong><span className="cell-subtitle mono">{item.code}</span></td>
                      <td>{[item.enseignant_prenom, item.enseignant_nom].filter(Boolean).join(" ") || "—"}</td>
                      <td className="tabular">{item.nombre_seances ?? "—"}</td>
                      <td className="tabular">{item.nombre_presents ?? "—"}</td>
                      <td className="tabular">{item.nombre_retards ?? 0}</td>
                      <td className="tabular">{item.nombre_absences_justifiees ?? 0}</td>
                      <td className="tabular">{item.nombre_absences_injustifiees ?? item.nombre_absences ?? 0}</td>
                      <td><strong className="tabular">{Number(item.taux_assiduite ?? item.taux_presence ?? 0).toFixed(1)} %</strong></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function Kpi({ icon, label, value, note }) {
  return (
    <section className="panel kpi-card">
      <div className="kpi-topline">
        <p>{label}</p>
        <span className="kpi-icon"><Icon name={icon} size={17} /></span>
      </div>
      <strong className="kpi-value tabular">{value}</strong>
      <span>{note}</span>
    </section>
  );
}
