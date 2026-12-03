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
    { to: "/etudiant/carte", label: "Accueil", icon: "home" },
    { to: "/etudiant/absences", label: "Mes absences", mobileLabel: "Présences", icon: "calendar" },
    { to: "/etudiant/notifications", label: "Notifications", icon: "bell" },
    { to: "/profil", label: "Mon profil", mobileLabel: "Profil", icon: "user" },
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

  const items = navigation[user?.role] || [];
  const mobileItems = user?.role === "etudiant"
    ? items.filter((item) => item.to !== "/etudiant/notifications")
    : items;
  const fullName = [user?.prenom, user?.nom].filter(Boolean).join(" ");
  const initials = [user?.prenom?.[0], user?.nom?.[0]].filter(Boolean).join("").toUpperCase();

  return (
    <>
      <aside className="workspace-sidebar" aria-label="Navigation principale">
        <NavLink className="workspace-brand" to="/" aria-label="Accueil du portail">
          <span className="workspace-brand-mark"><Icon name="qrCode" size={22} /></span>
          <span><strong>PresenceQR</strong><small>Gestion des présences</small></span>
        </NavLink>
        <p className="sidebar-section-label">ESPACE {roleLabel(user?.role).toLocaleUpperCase("fr-FR")}</p>
        <nav className="sidebar-navigation">
          {items.map((item) => (
            <NavigationLink
              key={item.to}
              item={item}
              unreadCount={unreadCount}
              notificationError={notificationError}
            />
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="user-avatar">{initials || "U"}</span>
            <span className="sidebar-user-copy"><strong>{fullName || "Utilisateur"}</strong><small>{roleLabel(user?.role)}</small></span>
          </div>
          <button type="button" className="sidebar-logout" onClick={signOut}>
            <Icon name="logout" size={17} /><span>Déconnexion</span>
          </button>
        </div>
      </aside>

      <header className="workspace-topbar">
        <div className="topbar-heading">
          <span className="topbar-breadcrumb">PresenceQR <span>/</span> {roleLabel(user?.role)}</span>
          <strong>Gestion des présences académiques</strong>
        </div>
        <div className="topbar-actions">
          {user?.role === "etudiant" && (
            <NavLink
              to="/etudiant/notifications"
              className="topbar-notifications"
              aria-label={notificationError
                ? `Notifications. ${notificationError}`
                : `Notifications${unreadCount ? `, ${unreadCount} non lue${unreadCount > 1 ? "s" : ""}` : ""}`}
              title={notificationError || "Notifications"}
            >
              <Icon name={notificationError ? "alertCircle" : "bell"} size={19} />
              {unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? "99+" : unreadCount}</span>}
            </NavLink>
          )}
          <NavLink to="/profil" className="topbar-user">
            <span className="user-avatar">{initials || "U"}</span>
            <span><strong>{fullName || "Utilisateur"}</strong><small>{roleLabel(user?.role)}</small></span>
          </NavLink>
          <button type="button" className="mobile-logout" onClick={signOut} aria-label="Déconnexion" title="Déconnexion">
            <Icon name="logout" size={17} />
          </button>
        </div>
      </header>

      <nav className="mobile-bottom-nav" aria-label="Navigation mobile">
        {mobileItems.map((item) => (
          <NavigationLink
            key={item.to}
            item={item}
            unreadCount={unreadCount}
            notificationError={notificationError}
            mobile
          />
        ))}
      </nav>
    </>
  );
}

function NavigationLink({ item, unreadCount, notificationError, mobile = false }) {
  const isNotifications = item.to === "/etudiant/notifications";
  return (
    <NavLink
      to={item.to}
      end={item.to === "/admin/dashboard" || item.to === "/etudiant/carte"}
      className={mobile ? "mobile-nav-link" : "sidebar-nav-link"}
      aria-label={isNotifications && unreadCount
        ? `Notifications, ${unreadCount} non lue${unreadCount > 1 ? "s" : ""}`
        : undefined}
      title={isNotifications ? notificationError || undefined : undefined}
    >
      <span className="nav-link-icon">
        <Icon name={item.icon} size={19} />
        {isNotifications && unreadCount > 0 && <span className="nav-indicator">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </span>
      <span>{mobile ? item.mobileLabel || item.label : item.label}</span>
    </NavLink>
  );
}

function roleLabel(role) {
  return {
    administrateur: "Administration",
    enseignant: "Enseignant",
    etudiant: "Étudiant",
  }[role] || "Compte";
}
