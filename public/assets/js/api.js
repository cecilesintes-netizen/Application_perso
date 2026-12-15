// Appels au serveur (Cloudflare Pages Functions).

export class ApiError extends Error {
  constructor(status, message, body = {}) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

let onLocked = null;   // appelé quand le code PIN est redemandé (423)
let onLoggedOut = null; // appelé quand la session n'existe plus (401)
export function setAuthHandlers(locked, loggedOut) {
  onLocked = locked;
  onLoggedOut = loggedOut;
}

export async function api(path, { method = 'GET', body, quiet = false } = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: {
        'x-requested-with': 'mon-budget',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Pas de connexion internet. Vos dernières modifications ne sont peut-être pas enregistrées.');
  }
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* réponse vide */
  }
  if (!res.ok) {
    if (!quiet && res.status === 423 && onLocked) onLocked();
    if (!quiet && res.status === 401 && onLoggedOut && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) onLoggedOut();
    throw new ApiError(res.status, data.error || 'Erreur ' + res.status, data);
  }
  return data;
}

export const apiPost = (path, body, opts = {}) => api(path, { ...opts, method: 'POST', body: body ?? {} });
