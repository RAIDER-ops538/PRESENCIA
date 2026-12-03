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
  const fullName = [account?.prenom, account?.nom].filter(Boolean).join(" ");
  const initials = [account?.prenom?.[0], account?.nom?.[0]].filter(Boolean).join("").toUpperCase();
  const role = roleLabels[account?.role] || account?.role;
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
    <main className="page-shell profile-page">
      <div className="page-heading profile-page-heading">
        <div>
          <p className="eyebrow">ESPACE PERSONNEL</p>
          <h1>Mon profil</h1>
          <p className="page-description">Gérez vos informations de compte et renforcez la sécurité de vos accès.</p>
        </div>
        <span className="profile-account-status"><span />Compte actif</span>
      </div>
      <ErrorMessage message={error} />
      <ToastMessage message={notice} />
      {loading ? <LoadingRows count={4} /> : (
        <div className="profile-layout">
          <section className="panel profile-details">
            <header className="profile-identity">
              <span className="profile-avatar">{initials || "U"}</span>
              <span className="profile-identity-copy">
                <strong>{fullName || "Utilisateur"}</strong>
                <small>{account?.email || "—"}</small>
              </span>
              <span className="profile-role-chip"><Icon name="shield" size={14} />{role || "Compte"}</span>
            </header>
            <div className="profile-card-heading">
              <div><h2>Informations personnelles</h2><p>Ces informations sont gérées par l’administration.</p></div>
              <span className="profile-heading-icon"><Icon name="user" size={17} /></span>
            </div>
            <dl className="profile-list">
              {details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
            </dl>
          </section>
          <section className="panel profile-password">
            <div className="profile-security-heading">
              <span className="profile-security-icon"><Icon name="lock" size={19} /></span>
              <div><p className="eyebrow">SÉCURITÉ</p><h2>Modifier le mot de passe</h2><p>Choisissez un mot de passe d’au moins 8 caractères.</p></div>
            </div>
            <form className="profile-password-form" onSubmit={changePassword}>
              <label className="field"><span>Mot de passe actuel</span><input type="password" autoComplete="current-password" value={form.ancien_mot_de_passe} onChange={(event) => setForm({ ...form, ancien_mot_de_passe: event.target.value })} required /></label>
              <label className="field"><span>Nouveau mot de passe</span><input type="password" autoComplete="new-password" minLength="8" value={form.nouveau_mot_de_passe} onChange={(event) => setForm({ ...form, nouveau_mot_de_passe: event.target.value })} required /></label>
              <label className="field"><span>Confirmer le nouveau mot de passe</span><input type="password" autoComplete="new-password" minLength="8" value={form.confirmation} onChange={(event) => setForm({ ...form, confirmation: event.target.value })} required /></label>
              <div className="profile-password-hint"><Icon name="shield" size={15} /><span>Votre mot de passe actuel est vérifié avant toute modification.</span></div>
              <div className="profile-form-actions"><button type="submit" className={`button button-primary ${saving ? "is-loading" : ""}`} disabled={saving} aria-busy={saving}><Icon name="lock" />{saving ? "Enregistrement…" : "Enregistrer le mot de passe"}</button></div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
