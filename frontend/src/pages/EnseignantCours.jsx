import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import StatusBadge from "../components/StatusBadge.jsx";
import Icon from "../components/Icon.jsx";
import { EmptyState, ErrorMessage, LoadingRows } from "../components/PageState.jsx";

export default function EnseignantCours() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/cours");
      setCourses(Array.isArray(result) ? result : result.cours || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <main className="page-shell">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Espace enseignant</p>
          <h1>Mes cours</h1>
          <p className="page-description">Retrouvez vos enseignements et accédez aux feuilles d’appel.</p>
        </div>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      {loading ? <LoadingRows count={5} /> : courses.length === 0 ? (
        <EmptyState title="Aucun cours à afficher" description="Les cours qui vous sont attribués apparaîtront ici." />
      ) : (
        <div className="course-list">
          {courses.map((course) => {
            const sessions = course.seances || course.sessions || [];
            return (
              <section className="panel course-panel" key={course.id}>
                <div className="course-heading">
                  <div>
                    <span className="course-code">{course.code}</span>
                    <h2>{course.intitule}</h2>
                    <p className="muted">{course.groupe_nom || course.groupe || "Groupe non précisé"}</p>
                  </div>
                  <span className="course-session-count"><Icon name="calendar" />{sessions.length} séance{sessions.length > 1 ? "s" : ""}</span>
                </div>
                {sessions.length === 0 ? (
                  <p className="inline-empty">Aucune séance planifiée pour ce cours.</p>
                ) : (
                  <div className="session-list">
                    {sessions.map((session) => (
                      <div className="session-row" key={session.id}>
                        <div className="session-date tabular">
                          <strong>{formatDate(session.date_seance)}</strong>
                          <span>{formatTime(session.heure_debut)} – {formatTime(session.heure_fin)}</span>
                        </div>
                        <span className="session-room">{session.salle || "Salle à confirmer"}</span>
                        <div className="session-actions">
                          <StatusBadge status={session.appel_valide ? "present" : "en_examen"}>
                            {session.appel_valide ? "Appel validé" : "À faire"}
                          </StatusBadge>
                          <Link className="button button-secondary button-small" to={`/enseignant/seances/${session.id}/appel`}>
                            <Icon name={session.appel_valide ? "file" : "scan"} />
                            {session.appel_valide ? "Consulter l’appel" : "Ouvrir l’appel / Scanner"}
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}

function formatDate(value) {
  if (!value) return "Date à confirmer";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date(`${String(value).slice(0, 10)}T12:00:00`));
}

function formatTime(value) {
  return value ? String(value).slice(0, 5) : "—";
}
