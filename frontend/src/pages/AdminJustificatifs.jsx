import { useCallback, useEffect, useRef, useState } from "react";
import { api, downloadFile, fetchFileBlob } from "../api.js";
import StatusBadge from "../components/StatusBadge.jsx";
import Icon from "../components/Icon.jsx";
import { EmptyState, ErrorMessage, LoadingRows, ToastMessage } from "../components/PageState.jsx";

export default function AdminJustificatifs() {
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [comment, setComment] = useState("");
  const [statusFilter, setStatusFilter] = useState("en_examen");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingDecision, setSavingDecision] = useState(null);
  const [downloading, setDownloading] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const attachmentRequest = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/justificatifs");
      setItems(Array.isArray(result) ? result : result.justificatifs || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
  }, [preview]);

  async function openAttachment(item) {
    const requestId = ++attachmentRequest.current;
    setSelected(item);
    setError("");
    setPreview(null);
    setDownloading(item.id);
    try {
      const file = await fetchFileBlob(`/justificatifs/${item.id}/fichier`);
      if (requestId !== attachmentRequest.current) return;
      setPreview({ id: item.id, url: URL.createObjectURL(file), type: file.type });
    } catch (requestError) {
      if (requestId === attachmentRequest.current) setError(requestError.message);
    } finally {
      if (requestId === attachmentRequest.current) setDownloading(null);
    }
  }

  function openReview(item) {
    setSelected(item);
    setComment(item.commentaire || "");
    setPreview(null);
    setError("");
    if (item.fichier) openAttachment(item);
  }

  async function downloadAttachment(item) {
    setError("");
    setDownloading(item.id);
    try {
      const extension = String(item.fichier || "").split(".").pop();
      await downloadFile(`/justificatifs/${item.id}/fichier`, `justificatif-${item.id}.${extension || "pdf"}`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDownloading(null);
    }
  }

  function closeReview() {
    if (saving) return;
    attachmentRequest.current += 1;
    setSelected(null);
    setPreview(null);
    setDownloading(null);
    setComment("");
  }

  async function decide(status) {
    if (!selected) return;
    setSaving(true);
    setSavingDecision(status);
    setError("");
    setNotice("");
    try {
      await api(`/justificatifs/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({ statut: status, commentaire: comment.trim() }),
      });
      setNotice(status === "accepte" ? "Le justificatif a été accepté." : "Le justificatif a été refusé.");
      setSelected(null);
      setPreview(null);
      setComment("");
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
      setSavingDecision(null);
    }

  }

  const counts = items.reduce((result, item) => {
    result[item.statut] = (result[item.statut] || 0) + 1;
    return result;
  }, {});
  const visibleItems = statusFilter === "all"
    ? items
    : items.filter((item) => item.statut === statusFilter);
  const tabs = [
    { id: "en_examen", label: "En examen", icon: "clock", count: counts.en_examen || 0 },
    { id: "accepte", label: "Acceptés", icon: "checkCircle", count: counts.accepte || 0 },
    { id: "refuse", label: "Refusés", icon: "x", count: counts.refuse || 0 },
    { id: "all", label: "Tous", icon: "file", count: items.length },
  ];

  return (
    <main className="page-shell">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Justificatifs</h1>
          <p className="page-description">Examinez les pièces déposées et notifiez votre décision.</p>
        </div>
        <button className="button button-secondary" onClick={load} disabled={loading}><Icon name="refresh" />Actualiser</button>
      </div>
      <ErrorMessage message={selected ? "" : error} onRetry={load} />
      <ToastMessage message={notice} />
      <section className="panel">
        <div className="justification-toolbar">
          <div><h2>Demandes reçues</h2><p>Consultez et traitez les pièces déposées.</p></div>
          <div className="status-tabs" role="tablist" aria-label="Filtrer les justificatifs">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.id}
                className={`status-tab ${statusFilter === tab.id ? "active" : ""}`}
                onClick={() => setStatusFilter(tab.id)}
              >
                <Icon name={tab.icon} />{tab.label}<span className="status-tab-count tabular">{tab.count}</span>
              </button>
            ))}
          </div>
        </div>
        {loading ? <LoadingRows count={5} /> : visibleItems.length === 0 ? (
          <EmptyState
            title={items.length ? "Aucune demande pour ce statut" : "Aucun justificatif déposé"}
            description={items.length ? "Choisissez un autre statut pour afficher les demandes." : "Les nouveaux dossiers apparaîtront dans cette liste."}
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table justification-table">
              <thead><tr><th>Étudiant</th><th>Groupe</th><th>Cours et séance</th><th>Date de dépôt</th><th>Motif</th><th>Statut</th><th>Date de décision</th><th /></tr></thead>
              <tbody>{visibleItems.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.prenom} {item.nom}</strong><span className="cell-subtitle mono">{item.numero_etudiant}</span></td>
                  <td>{item.groupe || <span className="muted">—</span>}</td>
                  <td><strong>{item.cours_intitule || item.code_cours}</strong><span className="cell-subtitle tabular">{formatDate(item.date_seance)} · {formatTime(item.heure_debut)}–{formatTime(item.heure_fin)}</span></td>
                  <td className="tabular">{formatDateTime(item.date_depot)}</td>
                  <td><span className="motif-excerpt">{item.motif}</span></td>
                  <td><StatusBadge status={item.statut} /></td>
                  <td className="tabular">{formatDateTime(item.date_decision)}</td>
                  <td><button className="button button-secondary button-small" onClick={() => openReview(item)}><Icon name="file" />Examiner</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      {selected && (
        <div className="drawer-backdrop" onMouseDown={(event) => event.target === event.currentTarget && closeReview()}>
          <aside className="review-drawer" role="dialog" aria-modal="true" aria-labelledby="review-title">
            <div className="modal-header">
              <div className="review-header-copy">
                <p className="eyebrow">{selected.statut === "en_examen" ? "Examen du dossier" : "Dossier traité"}</p>
                <h2 id="review-title">{selected.prenom} {selected.nom}</h2>
                <div className="review-header-meta"><span className="mono">{selected.numero_etudiant}</span><span>{selected.groupe}</span></div>
              </div>
              <div className="review-header-actions">
                <StatusBadge status={selected.statut} />
                <button className="icon-button" aria-label="Fermer" disabled={saving} onClick={closeReview}><Icon name="x" /></button>
              </div>
            </div>
            <ErrorMessage message={error} />
            <section className="review-timeline" aria-label="Historique du justificatif">
              <h3>Chronologie</h3>
              <div><Icon name="upload" className="timeline-icon" /><p><strong>Déposé</strong><time className="tabular">{formatDateTime(selected.date_depot)}</time></p></div>
              {selected.date_decision && (
                <div><Icon name="checkCircle" className="timeline-icon decided" /><p><strong>Décision rendue</strong><time className="tabular">{formatDateTime(selected.date_decision)}</time><span>par {selected.traite_par_nom || "Administrateur"}</span></p></div>
              )}
            </section>
            <section className="review-details">
              <h3>{selected.cours_intitule || selected.code_cours}</h3>
              <p className="tabular">{formatDate(selected.date_seance)} · {formatTime(selected.heure_debut)}–{formatTime(selected.heure_fin)}</p>
              <div className="review-motif">
                <span className="eyebrow">Motif de l’absence</span>
                <p>{selected.motif}</p>
              </div>
            </section>
            <section className="review-attachment">
              <h3><Icon name="file" className="heading-icon" />Pièce jointe</h3>
              {selected.fichier ? (
                <>
                  <div className="attachment-preview" aria-label="Aperçu de la pièce jointe">
                    {preview?.id === selected.id && preview.type.startsWith("image/") ? (
                      <img src={preview.url} alt="Pièce justificative de l’étudiant" />
                    ) : preview?.id === selected.id && preview.type === "application/pdf" ? (
                      <iframe src={preview.url} title="Aperçu du justificatif PDF" />
                    ) : downloading === selected.id ? (
                      <span role="status">Chargement de l’aperçu…</span>
                    ) : (
                      <span>Aperçu indisponible pour ce format.</span>
                    )}
                  </div>
                <div className="attachment-actions">
                  <button className="button button-secondary" disabled={downloading === selected.id} onClick={() => openAttachment(selected)}>
                    {downloading === selected.id ? "Chargement…" : <><Icon name="refresh" />Recharger l’aperçu</>}
                  </button>
                  <button className="button button-secondary" disabled={downloading === selected.id} onClick={() => downloadAttachment(selected)}>
                    {downloading === selected.id ? "Téléchargement…" : <><Icon name="download" />Télécharger</>}
                  </button>
                </div>
                </>
              ) : <p className="muted">Aucune pièce jointe n’est disponible.</p>}
            </section>
            {selected.statut === "en_examen" ? (
              <label className="field review-comment">
                <span>Commentaire administratif</span>
                <textarea id="decision-comment" rows="3" maxLength="1000" value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Précisez votre décision" aria-describedby="decision-comment-help" />
                <small id="decision-comment-help" className="muted">Obligatoire en cas de refus.</small>
              </label>
            ) : selected.commentaire ? (
              <section className="review-decision-comment">
                <h3>Commentaire administratif</h3>
                <p>{selected.commentaire}</p>
              </section>
            ) : null}
            {selected.statut === "en_examen" && (
              <div className="modal-actions">
                <button className={`button button-danger ${savingDecision === "refuse" ? "is-loading" : ""}`} disabled={saving || !comment.trim()} onClick={() => decide("refuse")} aria-busy={savingDecision === "refuse"}><Icon name="x" />Refuser</button>
                <button className={`button button-primary ${savingDecision === "accepte" ? "is-loading" : ""}`} disabled={saving} onClick={() => decide("accepte")} aria-busy={savingDecision === "accepte"}><Icon name="check" />Accepter le justificatif</button>
              </div>
            )}
          </aside>
        </div>
      )}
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

function formatDateTime(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

