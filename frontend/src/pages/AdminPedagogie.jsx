import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import StatusBadge from "../components/StatusBadge.jsx";
import Icon from "../components/Icon.jsx";
import { EmptyState, ErrorMessage, LoadingRows, ToastMessage } from "../components/PageState.jsx";

const initialGroup = { nom: "", annee: "" };
const initialCourse = { code: "", intitule: "", enseignant_id: "", groupe_id: "" };
const initialSession = { cours_id: "", date_seance: "", heure_debut: "", heure_fin: "", salle: "" };

export default function AdminPedagogie() {
  const [activeTab, setActiveTab] = useState("groupes");
  const [groups, setGroups] = useState([]);
  const [courses, setCourses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [groupForm, setGroupForm] = useState(initialGroup);
  const [courseForm, setCourseForm] = useState(initialCourse);
  const [sessionForm, setSessionForm] = useState(initialSession);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [groupResult, courseResult, sessionResult, userResult] = await Promise.all([
        api("/groupes"),
        api("/cours"),
        api("/seances"),
        api("/utilisateurs"),
      ]);
      const nextGroups = groupResult.groupes || [];
      const nextCourses = courseResult.cours || [];
      setGroups(nextGroups);
      setCourses(nextCourses);
      setSessions(sessionResult.seances || []);
      setTeachers((userResult.utilisateurs || []).filter(
        (user) => user.role === "enseignant" && user.actif && user.enseignant_id,
      ));
      setCourseForm((current) => ({
        ...current,
        groupe_id: current.groupe_id || String(nextGroups[0]?.id || ""),
      }));
      setSessionForm((current) => ({
        ...current,
        cours_id: current.cours_id || String(nextCourses[0]?.id || ""),
      }));
    } catch (requestError) {
      setError(requestError.message);
      return false;
    } finally {
      setLoading(false);
    }
    return true;
  }, []);

  useEffect(() => { load(); }, [load]);

  const tabs = useMemo(() => [
    { id: "groupes", label: "Groupes", icon: "users", count: groups.length },
    { id: "cours", label: "Cours", icon: "book", count: courses.length },
    { id: "seances", label: "Séances", icon: "calendar", count: sessions.length },
  ], [groups.length, courses.length, sessions.length]);

  async function createRecord(endpoint, body, reset, successMessage) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api(endpoint, { method: "POST", body: JSON.stringify(body) });
      reset();
      if (await load()) setNotice(successMessage);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function submitGroup(event) {
    event.preventDefault();
    return createRecord("/groupes", groupForm, () => setGroupForm(initialGroup), "Le groupe a été créé.");
  }

  function submitCourse(event) {
    event.preventDefault();
    return createRecord(
      "/cours",
      { ...courseForm, enseignant_id: Number(courseForm.enseignant_id), groupe_id: Number(courseForm.groupe_id) },
      () => setCourseForm((current) => ({ ...initialCourse, groupe_id: current.groupe_id })),
      "Le cours a été créé.",
    );
  }

  function submitSession(event) {
    event.preventDefault();
    return createRecord(
      "/seances",
      { ...sessionForm, cours_id: Number(sessionForm.cours_id) },
      () => setSessionForm((current) => ({ ...initialSession, cours_id: current.cours_id })),
      "La séance a été programmée.",
    );
  }

  return (
    <main className="page-shell">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Gestion pédagogique</h1>
          <p className="page-description">Organisez les promotions, les enseignements et les séances planifiées.</p>
        </div>
        <button type="button" className="button button-secondary" onClick={load} disabled={loading}><Icon name="refresh" />Actualiser</button>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      <ToastMessage message={notice} />
      <div className="panel pedagogy-panel">
        <div className="status-tabs pedagogy-tabs" role="tablist" aria-label="Sections pédagogiques">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`status-tab ${activeTab === tab.id ? "active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon name={tab.icon} />{tab.label}<span className="status-tab-count tabular">{tab.count}</span>
            </button>
          ))}
        </div>
        {loading ? <LoadingRows count={4} /> : (
          <>
            {activeTab === "groupes" && (
              <>
                <form className="pedagogy-form group-form" onSubmit={submitGroup}>
                  <label className="field"><span>Nom du groupe / promotion</span><input value={groupForm.nom} onChange={(event) => setGroupForm({ ...groupForm, nom: event.target.value })} maxLength="100" required /></label>
                  <label className="field"><span>Année académique</span><input value={groupForm.annee} onChange={(event) => setGroupForm({ ...groupForm, annee: event.target.value })} placeholder="2026–2027" maxLength="20" required /></label>
                  <button type="submit" className={`button button-primary ${saving ? "is-loading" : ""}`} disabled={saving}><Icon name="plus" />Créer le groupe</button>
                </form>
                {groups.length ? (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead><tr><th>Groupe</th><th>Année académique</th><th>Effectif</th></tr></thead>
                      <tbody>{groups.map((group) => (
                        <tr key={group.id}>
                          <td><strong>{group.nom}</strong></td>
                          <td className="tabular">{group.annee}</td>
                          <td className="tabular">{group.nombre_etudiants}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <EmptyState title="Aucun groupe enregistré" description="Créez un groupe pour pouvoir y associer des cours et des étudiants." />}
              </>
            )}
            {activeTab === "cours" && (
              <>
                <form className="pedagogy-form course-form" onSubmit={submitCourse}>
                  <label className="field"><span>Code du cours</span><input value={courseForm.code} onChange={(event) => setCourseForm({ ...courseForm, code: event.target.value })} maxLength="30" required /></label>
                  <label className="field"><span>Intitulé</span><input value={courseForm.intitule} onChange={(event) => setCourseForm({ ...courseForm, intitule: event.target.value })} maxLength="150" required /></label>
                  <label className="field"><span>Enseignant</span>
                    <select value={courseForm.enseignant_id} onChange={(event) => setCourseForm({ ...courseForm, enseignant_id: event.target.value })} required>
                      <option value="">Choisir un enseignant</option>
                      {teachers.map((teacher) => <option key={teacher.enseignant_id} value={teacher.enseignant_id}>{teacher.prenom} {teacher.nom}</option>)}
                    </select>
                  </label>
                  <label className="field"><span>Groupe</span>
                    <select value={courseForm.groupe_id} onChange={(event) => setCourseForm({ ...courseForm, groupe_id: event.target.value })} required>
                      <option value="">Choisir un groupe</option>
                      {groups.map((group) => <option key={group.id} value={group.id}>{group.nom}</option>)}
                    </select>
                  </label>
                  <button type="submit" className={`button button-primary ${saving ? "is-loading" : ""}`} disabled={saving || !teachers.length || !groups.length}><Icon name="plus" />Créer le cours</button>
                </form>
                {courses.length ? (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead><tr><th>Cours</th><th>Enseignant</th><th>Groupe</th><th>Séances</th></tr></thead>
                      <tbody>{courses.map((course) => (
                        <tr key={course.id}>
                          <td><strong>{course.intitule}</strong><span className="cell-subtitle mono">{course.code}</span></td>
                          <td>{[course.enseignant_prenom, course.enseignant_nom].filter(Boolean).join(" ") || "—"}</td>
                          <td>{course.groupe_nom}</td>
                          <td className="tabular">{course.seances?.length || 0}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <EmptyState title="Aucun cours enregistré" description="Créez un cours puis programmez ses séances." />}
                {!teachers.length && <p className="inline-empty">Créez d’abord un compte enseignant pour pouvoir attribuer un cours.</p>}
              </>
            )}
            {activeTab === "seances" && (
              <>
                <form className="pedagogy-form session-form" onSubmit={submitSession}>
                  <label className="field"><span>Cours</span>
                    <select value={sessionForm.cours_id} onChange={(event) => setSessionForm({ ...sessionForm, cours_id: event.target.value })} required>
                      <option value="">Choisir un cours</option>
                      {courses.map((course) => <option key={course.id} value={course.id}>{course.code} · {course.intitule}</option>)}
                    </select>
                  </label>
                  <label className="field"><span>Date</span><input type="date" value={sessionForm.date_seance} onChange={(event) => setSessionForm({ ...sessionForm, date_seance: event.target.value })} required /></label>
                  <label className="field"><span>Début</span><input type="time" value={sessionForm.heure_debut} onChange={(event) => setSessionForm({ ...sessionForm, heure_debut: event.target.value })} required /></label>
                  <label className="field"><span>Fin</span><input type="time" value={sessionForm.heure_fin} onChange={(event) => setSessionForm({ ...sessionForm, heure_fin: event.target.value })} required /></label>
                  <label className="field"><span>Salle</span><input value={sessionForm.salle} onChange={(event) => setSessionForm({ ...sessionForm, salle: event.target.value })} maxLength="50" required /></label>
                  <button type="submit" className={`button button-primary ${saving ? "is-loading" : ""}`} disabled={saving || !courses.length}><Icon name="calendar" />Programmer</button>
                </form>
                {sessions.length ? (
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead><tr><th>Cours</th><th>Groupe</th><th>Séance</th><th>Salle</th><th>État</th></tr></thead>
                      <tbody>{sessions.map((session) => (
                        <tr key={session.id}>
                          <td><strong>{session.cours_intitule}</strong><span className="cell-subtitle mono">{session.code_cours}</span></td>
                          <td>{session.groupe_nom}</td>
                          <td className="tabular">{formatDate(session.date_seance)}<span className="cell-subtitle">{formatTime(session.heure_debut)}–{formatTime(session.heure_fin)}</span></td>
                          <td>{session.salle}</td>
                          <td><StatusBadge status={session.appel_valide ? "present" : "en_examen"}>{session.appel_valide ? "Appel validé" : "À faire"}</StatusBadge></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <EmptyState title="Aucune séance programmée" description="Choisissez un cours et définissez son créneau et sa salle." />}
              </>
            )}
          </>
        )}
      </div>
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
