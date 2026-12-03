import { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import Icon from "../components/Icon.jsx";
import { EmptyState, ErrorMessage, LoadingRows } from "../components/PageState.jsx";

export default function EtudiantNotifications() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingAll, setSavingAll] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/notifications");
      setItems(Array.isArray(result) ? result : result.notifications || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function markAsRead(id) {
    try {
      await api(`/notifications/${id}/lue`, { method: "PATCH" });
      setItems((current) => current.map((item) => item.id === id ? { ...item, lue: true } : item));
      window.dispatchEvent(new Event("presence-notifications-updated"));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function markAllAsRead() {
    setSavingAll(true);
    setError("");
    try {
      await api("/notifications/lues", { method: "PATCH" });
      setItems((current) => current.map((item) => ({ ...item, lue: true })));
      window.dispatchEvent(new Event("presence-notifications-updated"));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingAll(false);
    }
  }

  const unreadCount = items.filter((item) => !item.lue).length;

  return (
    <main className="page-shell">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Espace étudiant</p>
          <h1>Notifications</h1>
          <p className="page-description">Les informations concernant le suivi de vos présences.</p>
        </div>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      <section className="panel">
        <div className="panel-toolbar">
          <div><h2><Icon name="bell" className="heading-icon" />Messages reçus</h2><p>{unreadCount} non lu(s)</p></div>
          {unreadCount > 0 && (
            <button type="button" className={`button button-secondary button-small ${savingAll ? "is-loading" : ""}`} disabled={savingAll} onClick={markAllAsRead} aria-busy={savingAll}>
              <Icon name="checkCircle" />Tout marquer comme lu
            </button>
          )}
        </div>
        {loading ? <LoadingRows /> : items.length === 0 ? (
          <EmptyState title="Vous êtes à jour" description="Aucune notification ne vous a été adressée." />
        ) : (
          <ul className="notification-list">
            {items.map((item) => (
              <li className={`notification-item ${item.lue ? "" : "notification-unread"}`} key={item.id}>
                <div className="notification-copy">
                  <p>{item.message}</p>
                  <time className="tabular">{formatDate(item.date_envoi)}</time>
                </div>
                {!item.lue && <button className="text-button" onClick={() => markAsRead(item.id)}><Icon name="check" />Marquer comme lu</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
