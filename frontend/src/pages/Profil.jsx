import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { ErrorMessage, LoadingRows, ToastMessage } from "../components/PageState.jsx";
import Icon from "../components/Icon.jsx";

const roleLabels = {
  etudiant: "Étudiant",
  enseignant: "Enseignant",
  administrateur: "Administrateur",
};

export default function Profil() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ ancien_mot_de_passe: "", nouveau_mot_de_passe: "", confirmation: "" });

  useEffect(() => {
    let active = true;
    api("/auth/profil")
      .then((result) => {
        if (active) setProfile(result.utilisateur);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function changePassword(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (form.nouveau_mot_de_passe.length < 8) {
      setError("Le nouveau mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    if (form.nouveau_mot_de_passe !== form.confirmation) {
      setError("La confirmation du nouveau mot de passe ne correspond pas.");
      return;
    }

    setSaving(true);
    try {
      const result = await api("/auth/mot-de-passe", {
        method: "PATCH",
        body: JSON.stringify({
          ancien_mot_de_passe: form.ancien_mot_de_passe,
          nouveau_mot_de_passe: form.nouveau_mot_de_passe,
        }),
      });
      setNotice(result.message || "Le mot de passe a été modifié.");
      setForm({ ancien_mot_de_passe: "", nouveau_mot_de_passe: "", confirmation: "" });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  const account = profile || user;
  const details = [
    ["Nom", account?.nom],
    ["Prénom", account?.prenom],
    ["Adresse e-mail", account?.email],
    ["Rôle", roleLabels[account?.role] || account?.role],
    ...(account?.numero_etudiant ? [["Numéro étudiant", account.numero_etudiant]] : []),
    ...(account?.groupe_nom ? [["Groupe", account.groupe_nom]] : []),
    ...(account?.departement ? [["Département", account.departement]] : []),
  ];

  return (
    <main className="page-shell">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Compte</p>
          <h1>Mon profil</h1>
          <p className="page-description">Consultez vos informations et sécurisez votre compte.</p>
        </div>
      </div>
      <ErrorMessage message={error} />
      <ToastMessage message={notice} />
      {loading ? <LoadingRows count={4} /> : (
        <div className="profile-layout">
          <section className="panel profile-details">
            <div className="panel-toolbar"><div><h2>Informations personnelles</h2><p>Ces informations sont gérées par l’administration.</p></div></div>
            <dl className="profile-list">
              {details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
            </dl>
          </section>
          <section className="panel profile-password">
            <div className="panel-toolbar"><div><h2><Icon name="lock" className="heading-icon" />Modifier le mot de passe</h2><p>Utilisez au moins 8 caractères.</p></div></div>
            <form className="profile-password-form" onSubmit={changePassword}>
              <label className="field"><span>Mot de passe actuel</span><input type="password" autoComplete="current-password" value={form.ancien_mot_de_passe} onChange={(event) => setForm({ ...form, ancien_mot_de_passe: event.target.value })} required /></label>
              <label className="field"><span>Nouveau mot de passe</span><input type="password" autoComplete="new-password" minLength="8" value={form.nouveau_mot_de_passe} onChange={(event) => setForm({ ...form, nouveau_mot_de_passe: event.target.value })} required /></label>
              <label className="field"><span>Confirmer le nouveau mot de passe</span><input type="password" autoComplete="new-password" minLength="8" value={form.confirmation} onChange={(event) => setForm({ ...form, confirmation: event.target.value })} required /></label>
              <div className="profile-form-actions"><button type="submit" className={`button button-primary ${saving ? "is-loading" : ""}`} disabled={saving}><Icon name="lock" />Enregistrer le mot de passe</button></div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
