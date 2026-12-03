import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { ErrorMessage } from "../components/PageState.jsx";

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="login-brand">
          <span className="brand-mark brand-mark-large">U</span>
          <div>
            <p className="eyebrow">Université</p>
            <h1>Portail de présence</h1>
          </div>
        </div>
        <p className="login-intro">Connectez-vous avec vos identifiants institutionnels pour accéder à votre espace.</p>
        <form className="login-form" onSubmit={submit}>
          <label className="field">
            <span>Adresse e-mail</span>
            <input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nom@universite.fr" required />
          </label>
          <label className="field">
            <span>Mot de passe</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Votre mot de passe" required />
          </label>
          <ErrorMessage message={error} />
          <button type="submit" className={`button button-primary button-full ${loading ? "is-loading" : ""}`} disabled={loading} aria-busy={loading}>
            Se connecter
          </button>
        </form>
        <p className="login-footnote">En cas de difficulté, contactez le service de scolarité.</p>
      </section>
      <footer className="login-footer">Espace sécurisé · Gestion des présences académiques</footer>
    </main>
  );
}
