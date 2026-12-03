import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { EmptyState, ErrorMessage, LoadingRows, ToastMessage } from "../components/PageState.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import Icon from "../components/Icon.jsx";

const initialForm = {
  nom: "",
  prenom: "",
  email: "",
  mot_de_passe: "",
  role: "etudiant",
  groupe_id: "",
  numero_etudiant: "",
  departement: "",
};

export default function AdminUtilisateurs() {
  const { user: currentUser } = useAuth();
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);

  const load = useCallback(async () => {
    setError("");
    setLoading(true);
    try {
      const [userResult, groupResult] = await Promise.all([
        api("/utilisateurs"),
        api("/groupes"),
      ]);
      setUsers(userResult.utilisateurs || []);
      setGroups(groupResult.groupes || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = {
        nom: form.nom.trim(),
        prenom: form.prenom.trim(),
        email: form.email.trim(),
        mot_de_passe: form.mot_de_passe,
        role: form.role,
      };
      if (form.role === "etudiant") {
        payload.groupe_id = Number(form.groupe_id);
        payload.numero_etudiant = form.numero_etudiant.trim();
      }
      if (form.role === "enseignant") payload.departement = form.departement.trim();
      await api("/utilisateurs", { method: "POST", body: JSON.stringify(payload) });
      setForm(initialForm);
      setCreateOpen(false);
      setNotice("Le compte a été créé.");
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function updateAccountStatus(account, active) {
    setError("");
    setUpdatingId(account.id);
    try {
      await api(`/utilisateurs/${account.id}/actif`, {
        method: "PATCH",
        body: JSON.stringify({ actif: active }),
      });
      setUsers((current) => current.map((item) => item.id === account.id ? { ...item, actif: active } : item));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUpdatingId(null);
    }
  }

  async function validateTeacher(account) {
    setError("");
    setNotice("");
    setUpdatingId(account.id);
    try {
      await api(`/utilisateurs/${account.id}/validation`, { method: "PATCH" });
      setUsers((current) => current.map((item) => item.id === account.id
        ? { ...item, statut_validation: "valide" }
        : item));
      setNotice(`Le compte de ${account.prenom} ${account.nom} est validé.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUpdatingId(null);
    }
  }

  const visibleUsers = users.filter((account) => {
    const searchText = `${account.nom} ${account.prenom} ${account.email} ${account.numero_etudiant || ""} ${account.groupe_nom || ""} ${account.departement || ""}`.toLocaleLowerCase("fr");
    return (roleFilter === "all" || account.role === roleFilter) && searchText.includes(search.trim().toLocaleLowerCase("fr"));
  });

  return (
    <main className="page-shell">
      <div className="page-heading">
        <div><p className="eyebrow">Administration</p><h1>Utilisateurs</h1><p className="page-description">Créez un accès et gérez les comptes académiques.</p></div>
        <button type="button" className="button button-primary" onClick={() => { setError(""); setCreateOpen(true); }}>
          <Icon name="plus" />
          Créer un compte
        </button>
      </div>
      <ErrorMessage message={createOpen ? "" : error} />
      <ToastMessage message={notice} />
      <section className="panel created-users">
        <div className="panel-toolbar">
          <div><h2>Comptes utilisateurs</h2><p>{users.length} compte{users.length === 1 ? "" : "s"} enregistré{users.length === 1 ? "" : "s"}</p></div>
          <button type="button" className="button button-secondary button-small" onClick={load} disabled={loading}><Icon name="refresh" />Actualiser</button>
        </div>
        <div className="user-filter-bar">
          <label className="field">
            <span>Rechercher</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nom, e-mail, numéro étudiant…" />
          </label>
          <label className="field">
            <span>Rôle</span>
            <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
              <option value="all">Tous les rôles</option>
              <option value="etudiant">Étudiants</option>
              <option value="enseignant">Enseignants</option>
              <option value="administrateur">Administrateurs</option>
            </select>
          </label>
        </div>
        {loading ? <LoadingRows count={5} /> : visibleUsers.length === 0 ? (
          <EmptyState title="Aucun utilisateur trouvé" description="Modifiez la recherche ou le filtre de rôle." />
        ) : <div className="table-scroll"><table className="data-table">
            <thead><tr><th>Utilisateur</th><th>E-mail</th><th>Rôle</th><th>Groupe / département</th><th>État</th><th /></tr></thead>
            <tbody>{visibleUsers.map((account) => <tr key={account.id}>
              <td><strong>{account.prenom} {account.nom}</strong><span className="cell-subtitle">{account.numero_etudiant}</span></td>
              <td>{account.email}</td><td>{roleLabel(account.role)}</td><td>{account.groupe_nom || account.departement || "—"}</td>
              <td><StatusBadge status={account.statut_validation === "en_attente"
                ? "en_attente"
                : account.actif === false ? "desactive" : "actif"} /></td>
              <td>{account.id !== currentUser?.id && (account.statut_validation === "en_attente"
                ? <button
                    className="text-button"
                    disabled={updatingId === account.id}
                    aria-busy={updatingId === account.id}
                    onClick={() => validateTeacher(account)}
                  >{updatingId === account.id ? "Validation…" : "Valider le compte"}</button>
                : <button
                    className={`text-button ${account.actif !== false ? "text-danger" : ""}`}
                    disabled={updatingId === account.id}
                    aria-busy={updatingId === account.id}
                    onClick={() => updateAccountStatus(account, account.actif === false)}
                  >{updatingId === account.id ? "Mise à jour…" : account.actif === false ? "Réactiver" : "Désactiver"}</button>)}</td>
            </tr>)}</tbody>
          </table></div>}
      </section>
      {createOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !saving && setCreateOpen(false)}>
          <section className="modal user-create-modal" role="dialog" aria-modal="true" aria-labelledby="create-user-title">
            <div className="modal-header">
              <div><p className="eyebrow">Administration</p><h2 id="create-user-title">Créer un compte</h2></div>
              <button type="button" className="icon-button" aria-label="Fermer" disabled={saving} onClick={() => setCreateOpen(false)}><Icon name="x" /></button>
            </div>
            <p className="muted user-form-description">Les champs du profil académique dépendent du rôle choisi.</p>
            <ErrorMessage message={error} />
            <form className="user-form" onSubmit={submit}>
              <label className="field"><span>Prénom</span><input value={form.prenom} onChange={(event) => update("prenom", event.target.value)} required /></label>
              <label className="field"><span>Nom</span><input value={form.nom} onChange={(event) => update("nom", event.target.value)} required /></label>
              <label className="field"><span>Adresse e-mail</span><input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} required /></label>
              <label className="field"><span>Mot de passe provisoire</span><input type="password" minLength="8" value={form.mot_de_passe} onChange={(event) => update("mot_de_passe", event.target.value)} required /></label>
              <label className="field"><span>Rôle</span>
                <select value={form.role} onChange={(event) => update("role", event.target.value)}>
                  <option value="etudiant">Étudiant</option>
                  <option value="enseignant">Enseignant</option>
                  <option value="administrateur">Administrateur</option>
                </select>
              </label>
              {form.role === "etudiant" && <>
                <label className="field"><span>Groupe</span>
                  <select value={form.groupe_id} onChange={(event) => update("groupe_id", event.target.value)} required>
                    <option value="">Sélectionner un groupe</option>
                    {groups.map((group) => <option key={group.id} value={group.id}>{group.nom} · {group.annee}</option>)}
                  </select>
                </label>
                <label className="field"><span>Numéro étudiant</span><input value={form.numero_etudiant} onChange={(event) => update("numero_etudiant", event.target.value)} required /></label>
              </>}
              {form.role === "enseignant" && <label className="field"><span>Département</span><input value={form.departement} onChange={(event) => update("departement", event.target.value)} required /></label>}
              <div className="modal-actions user-form-actions">
                <button type="button" className="button button-secondary" disabled={saving} onClick={() => setCreateOpen(false)}>Annuler</button>
                <button className={`button button-primary ${saving ? "is-loading" : ""}`} disabled={saving} aria-busy={saving}><Icon name="plus" />Créer l’utilisateur</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}

function roleLabel(role) {
  return { etudiant: "Étudiant", enseignant: "Enseignant", administrateur: "Administrateur" }[role] || role;
}
