const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:3000/api";

export async function api(path, options = {}) {
  const token = sessionStorage.getItem("presence_token") || localStorage.getItem("presence_token");
  const headers = new Headers(options.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!(options.body instanceof FormData) && options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error("Le serveur est indisponible. Réessayez dans quelques instants.");
  }

  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message = typeof payload === "object" && payload
      ? payload.message || payload.erreur
      : payload;
    throw new Error(message || `La requête a échoué (${response.status}).`);
  }
  return payload;
}

export function toQueryString(params) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== "" && value !== null && value !== undefined) query.set(key, value);
  });
  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}

export async function fetchFileBlob(path) {
  const token = sessionStorage.getItem("presence_token") || localStorage.getItem("presence_token");
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new Error("Le serveur est indisponible. Réessayez dans quelques instants.");
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.message || `Le fichier n’a pas pu être chargé (${response.status}).`);
  }
  return response.blob();
}

export async function downloadFile(path, filename) {
  const url = URL.createObjectURL(await fetchFileBlob(path));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "justificatif";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
