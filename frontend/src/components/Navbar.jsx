import { useCallback, useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import Icon from "./Icon.jsx";

const navigation = {
  enseignant: [
    { to: "/enseignant/cours", label: "Mes cours", icon: "book" },
    { to: "/profil", label: "Mon profil", icon: "user" },
  ],
  etudiant: [
    { to: "/etudiant/absences", label: "Absences", icon: "file" },
    { to: "/etudiant/notifications", label: "Notifications", icon: "bell" },
    { to: "/etudiant/carte", label: "Ma carte", icon: "scan" },
    { to: "/profil", label: "Mon profil", icon: "user" },
  ],
  administrateur: [
    { to: "/admin/dashboard", label: "Vue d’ensemble", icon: "chart" },
    { to: "/admin/justificatifs", label: "Justificatifs", icon: "file" },
    { to: "/admin/utilisateurs", label: "Utilisateurs", icon: "users" },
    { to: "/admin/pedagogie", label: "Pédagogie", icon: "book" },
    { to: "/profil", label: "Mon profil", icon: "user" },
  ],
};

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationError, setNotificationError] = useState("");

  const loadUnreadCount = useCallback(async () => {
    try {
      const result = await api("/notifications/non-lues/count");
      setUnreadCount(Number(result.count || 0));
      setNotificationError("");
    } catch (requestError) {
      setNotificationError(requestError.message);
    }
  }, []);

  useEffect(() => {
    if (user?.role !== "etudiant") {
      setUnreadCount(0);
      setNotificationError("");
      return undefined;
    }

    loadUnreadCount();
    const interval = window.setInterval(loadUnreadCount, 20000);
    window.addEventListener("presence-notifications-updated", loadUnreadCount);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("presence-notifications-updated", loadUnreadCount);
    };
  }, [loadUnreadCount, user?.role]);

  function signOut() {
    logout();
    navigate("/login");
  }

  return (
    <header className="topbar">
      <NavLink className="brand" to="/" aria-label="Accueil du portail">
        <span className="brand-mark">U</span>
        <span className="brand-copy">
          <strong>Portail universitaire</strong>
          <span>Présences & absences</span>
        </span>
      </NavLink>
      <nav className="top-nav" aria-label="Navigation principale">
        {(navigation[user?.role] || []).map((item) => {
          const isNotifications = item.to === "/etudiant/notifications";
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/admin/dashboard"}
              className="nav-link-with-icon"
              aria-label={isNotifications && unreadCount ? `Notifications, ${unreadCount} non lue${unreadCount > 1 ? "s" : ""}` : undefined}
              title={isNotifications ? notificationError || undefined : undefined}
            >
              <Icon name={item.icon} size={16} className="nav-icon" />
              <span>{item.label}</span>
              {isNotifications && unreadCount > 0 && (
                <span className="notification-count">{unreadCount > 99 ? "99+" : unreadCount}</span>
              )}
            </NavLink>
          );
        })}
        {notificationError && user?.role === "etudiant" && (
          <span className="notification-error" role="status">{notificationError}</span>
        )}
      </nav>
      <div className="account-area">
        <div className="account-label">
          <strong>{user?.prenom} {user?.nom}</strong>
          <span>{roleLabel(user?.role)}</span>
        </div>
        <button className="button button-quiet button-small" onClick={signOut}>Déconnexion</button>
      </div>
    </header>
  );
}

function roleLabel(role) {
  return {
    administrateur: "Administration",
    enseignant: "Enseignant",
    etudiant: "Étudiant",
  }[role] || "Compte";
}
