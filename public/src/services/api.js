// Client for the Cloudflare Worker API. Calls carry the caller's Firebase ID token when signed in.
import { idToken } from './auth.js';
import { track } from '../core/dom.js';
import { session } from '../core/session.js';

export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error || `Request failed (${status})`);
    this.status = status;
    this.data = data || {};
  }
}

function send(method, path, opts) {
  const p = request(method, path, opts);
  return method === 'GET' ? p : track(p);
}

async function request(method, path, { body, headers = {}, raw = false } = {}) {
  const token = await idToken();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { ...(raw ? {} : { 'content-type': 'application/json' }), ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(session.acting ? { 'x-office': session.acting } : {}) },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { error: 'We could not reach the server. Check your connection and try again.' });
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && data?.deviceRevoked) {
    // This device was disabled from the resident's Security page (lost phone): sign it out for good.
    const { signOutUser } = await import('./auth.js');
    try { localStorage.removeItem('vhr.resident'); } catch { /* nothing stored */ }
    await signOutUser().catch(() => {});
    location.replace('/signin');
  }
  if (!res.ok) throw new ApiError(res.status, data);
  // A leader's office pages refresh their lists after every change they make (see services/db.js).
  if (session.acting && method !== 'GET' && !path.startsWith('/office/')) window.dispatchEvent(new Event('vhr-data-changed'));
  return data;
}

export const api = {
  get: (path) => send('GET', path),
  post: (path, body = {}) => send('POST', path, { body }),
  patch: (path, body = {}) => send('PATCH', path, { body }),
  del: (path) => send('DELETE', path),
  /** Uploads a File as the raw request body (R2 via the Worker). */
  upload: (path, file, extra = {}) => send('POST', path, {
    raw: true, body: file,
    headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name || 'file'), ...extra },
  }),
};
