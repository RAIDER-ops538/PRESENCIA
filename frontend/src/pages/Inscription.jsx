import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import Icon from "../components/Icon.jsx";
import { ErrorMessage } from "../components/PageState.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const initialForm = {
  role: "etudiant",
  prenom: "",
  nom: "",
  email: "",
  mot_de_passe: "",
  confirmation: "",
  groupe_id: "",
  numero_etudiant: "",
  departement: "",
};

export default function Inscription() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(initialForm);
  const [groups, setGroups] = useState([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupsError, setGroupsError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const selectedGroupId = useRef("");

  const loadGroups = useCallback(async () => {
    setGroupsLoading(true);
    setGroupsError("");
    try {
      const result = await api("/auth/inscription/groupes");
      const availableGroups = Array.isArray(result.groupes) ? result.groupes : [];
      setGroups(availableGroups);
      if (selectedGroupId.current && !availableGroups.some((group) => String(group.id) === selectedGroupId.current)) {
        selectedGroupId.current = "";
        setForm((current) => ({ ...current, groupe_id: "" }));
        setError("La classe sélectionnée n’est plus disponible. Choisissez une autre classe.");
      }
    } catch (requestError) {
      setGroupsError(requestError.message);
    } finally {
      setGroupsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGroups();
    let lastRefresh = Date.now();
    const refreshVisibleGroups = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastRefresh < 1000) return;
      lastRefresh = Date.now();
      loadGroups();
    };
    window.addEventListener("focus", refreshVisibleGroups);
    document.addEventListener("visibilitychange", refreshVisibleGroups);
    return () => {
      window.removeEventListener("focus", refreshVisibleGroups);
      document.removeEventListener("visibilitychange", refreshVisibleGroups);
    };
  }, [loadGroups]);

  function update(key, value) {
    if (key === "groupe_id") selectedGroupId.current = value;
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (form.role === "etudiant" && !form.groupe_id) {
      setError("Choisissez une classe avant de continuer.");
      return;
    }
    if (form.mot_de_passe !== form.confirmation) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }

    setSubmitting(true);
    let openStudentCard = false;
    try {
      if (form.role === "etudiant") {
        const groupResult = await api("/auth/inscription/groupes");
        const availableGroups = Array.isArray(groupResult.groupes) ? groupResult.groupes : [];
        setGroups(availableGroups);
        if (!availableGroups.some((group) => String(group.id) === String(form.groupe_id))) {
          selectedGroupId.current = "";
          update("groupe_id", "");
          throw new Error("La classe sélectionnée n’est plus disponible. Choisissez une autre classe.");
        }
      }

      const payload = {
        role: form.role,
        prenom: form.prenom.trim(),
        nom: form.nom.trim(),
        email: form.email.trim(),
        mot_de_passe: form.mot_de_passe,
      };
      if (form.role === "etudiant") {
        payload.groupe_id = Number(form.groupe_id);
        payload.numero_etudiant = form.numero_etudiant.trim();
      } else {
        payload.departement = form.departement.trim();
      }

      const result = await api("/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setSuccess(result.message);

      if (form.role === "etudiant") {
        try {
          await login(form.email.trim(), form.mot_de_passe, "etudiant", false);
          openStudentCard = true;
        } catch (loginError) {
          setError(`Le compte est créé, mais la connexion automatique a échoué : ${loginError.message}`);
        }
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }

    if (openStudentCard) {
      navigate("/etudiant/carte", { replace: true, state: { ouvrirCarteEtudiante: true } });
    }
  }

  const canSubmit = !submitting && (form.role !== "etudiant" || (!groupsLoading && groups.length > 0));

  return (
    <main className="login-page registration-page">
      <section className="login-hero registration-hero">
        <Link className="login-hero-brand" to="/login" aria-label="Retour à la connexion">
          <span className="login-logo"><Icon name="qrCode" size={24} /></span>
          <span><strong>PresenceQR</strong><small>Gestion des présences</small></span>
        </Link>
        <div className="login-hero-copy">
          <h1>Votre présence<br /><span>en un scan.</span></h1>
          <p>Créez un accès adapté à votre parcours et retrouvez vos informations académiques au même endroit.</p>
          <div className="login-hero-features">
            <span><Icon name="graduation" size={18} /><span><strong>Carte étudiante</strong><small>Votre QR est créé avec votre compte</small></span></span>
            <span><Icon name="shield" size={18} /><span><strong>Compte enseignant</strong><small>Activé après validation administrative</small></span></span>
          </div>
        </div>
      </section>

      <section className="login-panel registration-panel">
        <div className="login-card registration-card">
          {success ? (
            <div className="registration-success" role="status">
              <span className="registration-success-icon"><Icon name="checkCircle" size={26} /></span>
              <p className="eyebrow">Demande enregistrée</p>
              <h2>Inscription envoyée</h2>
              <p>{success}</p>
              {error && <ErrorMessage message={error} />}
              <Link className="button button-primary button-full" to="/login">Retour à la connexion</Link>
            </div>
          ) : (
            <>
              <div className="login-heading registration-heading">
                <h2>Créer un compte</h2>
                <p>Choisissez votre espace</p>
              </div>
              <div className="login-role-picker registration-role-picker" role="group" aria-label="Type de compte">
                <button
                  type="button"
                  className={`login-role-option${form.role === "etudiant" ? " selected" : ""}`}
                  aria-pressed={form.role === "etudiant"}
                  onClick={() => { update("role", "etudiant"); setError(""); }}
                >
                  {form.role === "etudiant" && <span className="login-role-check"><Icon name="check" size={12} /></span>}
                  <span className="login-role-icon"><Icon name="graduation" size={22} /></span>
                  <strong>Étudiant</strong>
                </button>
                <button
                  type="button"
                  className={`login-role-option${form.role === "enseignant" ? " selected" : ""}`}
                  aria-pressed={form.role === "enseignant"}
                  onClick={() => { update("role", "enseignant"); setError(""); }}
                >
                  {form.role === "enseignant" && <span className="login-role-check"><Icon name="check" size={12} /></span>}
                  <span className="login-role-icon"><Icon name="presentation" size={22} /></span>
                  <strong>Enseignant</strong>
                </button>
              </div>

              <ErrorMessage message={error} />
              {form.role === "etudiant" && groupsError && <ErrorMessage message={groupsError} onRetry={loadGroups} />}
              {form.role === "etudiant" && groups.length === 0 && !groupsLoading && !groupsError && (
                <p className="registration-notice">Aucune classe n’est encore disponible. Demandez à l’administration de créer votre classe.</p>
              )}

              <form className="registration-form" onSubmit={submit}>
                <div className="registration-field-grid">
                  <label className="field login-field">
                    <span>Prénom</span>
                    <input value={form.prenom} onChange={(event) => update("prenom", event.target.value)} autoComplete="given-name" maxLength="100" required />
                  </label>
                  <label className="field login-field">
                    <span>Nom</span>
                    <input value={form.nom} onChange={(event) => update("nom", event.target.value)} autoComplete="family-name" maxLength="100" required />
                  </label>
                  <label className="field login-field registration-field-wide">
                    <span>Adresse e-mail</span>
                    <span className="login-input-wrap"><Icon name="mail" size={17} /><input type="email" autoComplete="email" value={form.email} onChange={(event) => update("email", event.target.value)} placeholder="prenom.nom@etablissement.cg" maxLength="150" required /></span>
                  </label>
                  {form.role === "etudiant" ? (
                    <>
                      <div className="field login-field registration-group-field">
                        <span id="registration-group-label">Classe</span>
                        <GroupSelect
                          groups={groups}
                          value={form.groupe_id}
                          onChange={(value) => { update("groupe_id", value); setError(""); }}
                          disabled={groupsLoading || groups.length === 0}
                          invalid={Boolean(error && !form.groupe_id)}
                        />
                      </div>
                      <label className="field login-field">
                        <span>Matricule officiel</span>
                        <input value={form.numero_etudiant} onChange={(event) => update("numero_etudiant", event.target.value)} maxLength="50" required />
                      </label>
                    </>
                  ) : (
                    <label className="field login-field registration-field-wide">
                      <span>Département</span>
                      <input value={form.departement} onChange={(event) => update("departement", event.target.value)} maxLength="100" required />
                    </label>
                  )}
                  <label className="field login-field">
                    <span>Mot de passe <small>(8 caractères minimum)</small></span>
                    <span className="login-input-wrap"><Icon name="lock" size={17} /><input type="password" autoComplete="new-password" value={form.mot_de_passe} onChange={(event) => update("mot_de_passe", event.target.value)} minLength="8" required /></span>
                  </label>
                  <label className="field login-field">
                    <span>Confirmer le mot de passe</span>
                    <span className="login-input-wrap"><Icon name="lock" size={17} /><input type="password" autoComplete="new-password" value={form.confirmation} onChange={(event) => update("confirmation", event.target.value)} minLength="8" required /></span>
                  </label>
                </div>
                {form.role === "enseignant" && (
                  <p className="registration-notice">La création d’un compte enseignant ne donne pas immédiatement accès à l’espace. L’administration doit d’abord valider votre demande.</p>
                )}
                <button type="submit" className={`button button-primary button-full ${submitting ? "is-loading" : ""}`} disabled={!canSubmit} aria-busy={submitting}>
                  {submitting ? "Création du compte…" : `Créer mon compte ${form.role === "etudiant" ? "étudiant" : "enseignant"}`}
                </button>
              </form>
              <p className="registration-login-link">Vous avez déjà un compte ? <Link to="/login">Se connecter</Link></p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

function GroupSelect({ groups, value, onChange, disabled, invalid }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const pickerRef = useRef(null);
  const listId = useId();
  const valueId = `${listId}-value`;
  const selectedIndex = groups.findIndex((group) => String(group.id) === String(value));
  const selectedGroup = selectedIndex >= 0 ? groups[selectedIndex] : null;

  useEffect(() => {
    if (!open) return undefined;
    function closeOutside(event) {
      if (!pickerRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function choose(group) {
    onChange(String(group.id));
    setOpen(false);
  }

  function handleKeyDown(event) {
    if (disabled || groups.length === 0) return;
    const lastIndex = groups.length - 1;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      if (!open) {
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : direction > 0 ? 0 : lastIndex);
        setOpen(true);
      } else {
        setActiveIndex((index) => (index + direction + groups.length) % groups.length);
      }
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(event.key === "Home" ? 0 : lastIndex);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) {
        choose(groups[activeIndex]);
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
    <div className={`registration-group-picker${open ? " is-open" : ""}`} ref={pickerRef}>
      <button
        type="button"
        className={`registration-group-trigger${invalid ? " is-invalid" : ""}`}
        role="combobox"
        aria-labelledby={`registration-group-label ${valueId}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && groups[activeIndex] ? `${listId}-${groups[activeIndex].id}` : undefined}
        aria-required="true"
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => {
          setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
          setOpen((current) => !current);
        }}
        onKeyDown={handleKeyDown}
      >
        <span id={valueId} className={`registration-group-value${selectedGroup ? "" : " is-placeholder"}`}>
          {selectedGroup ? (
            <>
              <strong>{selectedGroup.nom}</strong>
              <small>{selectedGroup.annee}</small>
            </>
          ) : "Choisir votre classe"}
        </span>
        <Icon name="chevronDown" size={17} className="registration-group-chevron" />
      </button>
      {open && (
        <div className="registration-group-menu" id={listId} role="listbox" aria-labelledby="registration-group-label">
          {groups.map((group, index) => {
            const selected = String(group.id) === String(value);
            return (
              <div
                key={group.id}
                id={`${listId}-${group.id}`}
                className={`registration-group-option${selected ? " selected" : ""}${activeIndex === index ? " active" : ""}`}
                role="option"
                aria-selected={selected}
                data-active={activeIndex === index}
                onPointerMove={() => setActiveIndex(index)}
                onClick={() => choose(group)}
              >
                <span className="registration-group-option-copy">
                  <strong>{group.nom}</strong>
                  <small>Année académique · {group.annee}</small>
                </span>
                {selected && <Icon name="check" size={17} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
