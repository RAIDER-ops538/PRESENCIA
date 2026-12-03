import { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import { ErrorMessage } from "./PageState.jsx";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["application/pdf", "image/jpeg", "image/png"];

export default function ModalJustificatif({ presence, onClose, onSubmitted }) {
  const [file, setFile] = useState(null);
  const [motif, setMotif] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape" && !saving) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  function chooseFile(candidate) {
    if (!candidate) return;
    if (!ACCEPTED_TYPES.includes(candidate.type)) {
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setError("Choisissez un fichier PDF, JPG ou PNG.");
      return;
    }
    if (candidate.size === 0) {
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setError("Le fichier sélectionné est vide.");
      return;
    }
    if (candidate.size > MAX_FILE_SIZE) {
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setError("Le fichier dépasse la limite de 5 Mo.");
      return;
    }
    setError("");
    setFile(candidate);
  }

  async function submit(event) {
    event.preventDefault();
    if (!file || !motif.trim()) {
      setError("Ajoutez une pièce jointe et indiquez le motif de votre absence.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const body = new FormData();
      body.append("fichier", file);
      body.append("motif", motif.trim());
      await api(`/presences/${presence.id}/justificatif`, { method: "POST", body });
      onSubmitted();
      onClose();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !saving && onClose()}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <div>
            <p className="eyebrow">Démarche étudiant</p>
            <h2 id="modal-title">Déposer un justificatif</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Fermer" disabled={saving} onClick={onClose}>×</button>
        </div>
        <div className="review-summary submission-summary">
          <strong>{presence.cours_intitule || presence.code_cours}</strong>
          <span>{formatDate(presence.date_seance)} · {formatTime(presence.heure_debut)} – {formatTime(presence.heure_fin)}</span>
        </div>
        <form onSubmit={submit}>
          <label className="field">
            <span>Motif de l’absence</span>
            <textarea rows="3" maxLength="1000" value={motif} onChange={(event) => setMotif(event.target.value)} placeholder="Précisez brièvement le motif" required />
          </label>
          <input
            ref={fileInput}
            className="visually-hidden"
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            disabled={saving}
            onChange={(event) => chooseFile(event.target.files?.[0])}
          />
          <div
            className={`upload-zone ${file ? "has-file" : ""}`}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (!saving) chooseFile(event.dataTransfer.files?.[0]);
            }}
          >
            {!file && <Icon name="upload" size={20} className="upload-zone-icon" />}
            <strong>Déposez un fichier ici</strong>
            <button type="button" className="button button-secondary button-small" disabled={saving} onClick={() => fileInput.current?.click()}>
              {file ? <><Icon name="refresh" />Remplacer le fichier</> : <><Icon name="file" />Parcourir les fichiers</>}
            </button>
            <span>PDF, JPG, PNG — Max 5 Mo</span>
            {file && (
              <div className="upload-file">
                <span><strong>{file.name}</strong><small>{formatFileSize(file.size)}</small></span>
                <button
                  type="button"
                  className="text-button text-danger"
                  disabled={saving}
                  onClick={() => {
                    setFile(null);
                    setError("");
                    if (fileInput.current) fileInput.current.value = "";
                  }}
                >
                  <Icon name="x" />Supprimer
                </button>
              </div>
            )}
          </div>
          <ErrorMessage message={error} />
          <div className="modal-actions">
            <button type="button" className="button button-secondary" disabled={saving} onClick={onClose}>Annuler</button>
            <button type="submit" className={`button button-primary ${saving ? "is-loading" : ""}`} disabled={saving} aria-busy={saving}><Icon name="upload" />Envoyer le justificatif</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(new Date(`${String(value).slice(0, 10)}T12:00:00`));
}

function formatTime(value) {
  return value ? String(value).slice(0, 5) : "—";
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} o`;
  return bytes < 1024 * 1024
    ? `${Math.round(bytes / 1024)} Ko`
    : `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}
