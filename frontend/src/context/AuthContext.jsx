import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { api } from "../api.js";

const AuthContext = createContext(null);
const TOKEN_KEY = "presence_token";
const USER_KEY = "presence_user";

function storedUser() {
  for (const storage of [sessionStorage, localStorage]) {
    try {
      const value = storage.getItem(USER_KEY);
      if (value) return JSON.parse(value);
    } catch {
      storage.removeItem(USER_KEY);
    }
  }
  return null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(storedUser);

  const login = useCallback(async (email, mot_de_passe, roleAttendu, rememberMe = true) => {
    const result = await api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, mot_de_passe }),
    });
    if (!result?.token || !result?.utilisateur) {
      throw new Error("La réponse du serveur est incomplète.");
    }
    if (roleAttendu && result.utilisateur.role !== roleAttendu) {
      throw new Error("Ces identifiants ne correspondent pas à l’espace sélectionné.");
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    const storage = rememberMe ? localStorage : sessionStorage;
    storage.setItem(TOKEN_KEY, result.token);
    storage.setItem(USER_KEY, JSON.stringify(result.utilisateur));
    setUser(result.utilisateur);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, login, logout }), [user, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth doit être utilisé dans AuthProvider.");
  return context;
}
