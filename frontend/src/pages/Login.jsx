import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import Icon from "../components/Icon.jsx";
import { ErrorMessage } from "../components/PageState.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedRole, setSelectedRole] = useState("etudiant");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [loading, setLoading] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    setError("");
    setRecoveryMessage("");
    setLoading(true);
    try {
      await login(email.trim(), password, selectedRole, rememberMe);
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-hero">
        <div className="login-hero-brand">
          <span className="login-logo"><Icon name="qrCode" size={24} /></span>
          <span><strong>PresenceQR</strong><small>Gestion des présences</small></span>
        </div>
        <div className="login-hero-copy">
          <p className="login-hero-overline">GESTION DES PRÉSENCES ACADÉMIQUES</p>
          <h1>Votre présence,<br /><span>en un scan.</span></h1>
          <p>Rapide, fiable et transparent, sans appel oral.</p>
          <div className="login-hero-features">
            <span><Icon name="qrCode" size={18} /><span><strong>Scan de la carte</strong><small>Au début et à la fin du cours</small></span></span>
            <span><Icon name="clock" size={18} /><span><strong>Statut automatique</strong><small>Calculé à partir des deux pointages</small></span></span>
            <span><Icon name="shield" size={18} /><span><strong>Accès protégé</strong><small>Chacun voit ce qui le concerne</small></span></span>
          </div>
        </div>
        <div className="login-hero-footer"><Icon name="shield" size={16} />Accès protégé aux données universitaires</div>
      </section>
      <section className="login-panel">
        <div className="login-card">
          <div className="login-heading">
            <h2>Connexion</h2>
            <p>Choisissez votre espace</p>
          </div>
          <div className="login-role-picker" role="group" aria-label="Choisissez votre espace">
            {[
              { id: "etudiant", label: "Étudiant", icon: "graduation" },
              { id: "enseignant", label: "Enseignant", icon: "presentation" },
              { id: "administrateur", label: "Administration", icon: "shield" },
            ].map((role) => (
              <button
                type="button"
                className={`login-role-option${selectedRole === role.id ? " selected" : ""}`}
                key={role.id}
                aria-pressed={selectedRole === role.id}
                onClick={() => setSelectedRole(role.id)}
              >
                {selectedRole === role.id && <span className="login-role-check"><Icon name="check" size={12} /></span>}
                <span className="login-role-icon"><Icon name={role.icon} size={22} /></span>
                <strong>{role.label}</strong>
              </button>
            ))}
          </div>
          <form className="login-form" onSubmit={submit}>
            <label className="field login-field">
              <span>Adresse e-mail</span>
              <span className="login-input-wrap"><Icon name="mail" size={17} /><input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="prenom.nom@etablissement.cg" required /></span>
            </label>
            <label className="field login-field">
              <span>Mot de passe</span>
              <span className="login-input-wrap"><Icon name="lock" size={17} /><input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Votre mot de passe" required /></span>
            </label>
            <div className="login-form-options">
              <label className="login-remember-option">
                <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
                <span>Se souvenir de moi</span>
              </label>
              <button type="button" className="login-recovery-link" onClick={() => setRecoveryMessage("Pour réinitialiser votre mot de passe, contactez le service de scolarité.")}>
                Mot de passe oublié ?
              </button>
            </div>
            <ErrorMessage message={error} />
            {recoveryMessage && <p className="login-recovery-message" role="status">{recoveryMessage}</p>}
            <button type="submit" className={`button button-primary button-full ${loading ? "is-loading" : ""}`} disabled={loading} aria-busy={loading}>
              {loading ? "Connexion…" : <><Icon name="logout" size={16} />Se connecter</>}
            </button>
          </form>
          <div className="login-assurance"><Icon name="qrCode" size={16} /><span>Pour pointer, aucune connexion : présentez votre carte.</span></div>
          <p className="login-signup-link">Pas encore de compte ? <Link to="/inscription">Créer un compte</Link></p>
          <p className="login-footnote">En cas de difficulté, contactez le service de scolarité.</p>
        </div>
        <footer className="login-footer">© PresenceQR · Portail de gestion des présences</footer>
      </section>
    </main>
  );
}
