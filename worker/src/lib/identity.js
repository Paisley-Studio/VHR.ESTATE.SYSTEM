// Firebase Authentication admin operations through the Identity Toolkit REST API.
import { emulatorHost, getAccessToken } from './google.js';
import { HttpError } from './http.js';

export function createIdentity(env) {
  const emu = emulatorHost(env, 'FIREBASE_AUTH_EMULATOR_HOST');
  const base = `${emu ? `http://${emu}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com'}/v1/projects/${env.FIREBASE_PROJECT_ID}`;

  async function call(path, body) {
    const token = emu ? 'owner' : await getAccessToken(env);
    const res = await fetch(`${base}/${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = data?.error?.message || '';
      if (code.startsWith('EMAIL_EXISTS')) throw new HttpError(409, 'An account with this email address already exists.');
      if (code.startsWith('WEAK_PASSWORD') || code.startsWith('INVALID_PASSWORD')) throw new HttpError(400, 'Password must be at least 8 characters.');
      if (code.startsWith('INVALID_EMAIL')) throw new HttpError(400, 'Email address is not valid.');
      throw new HttpError(502, `Authentication service error: ${code || res.status}`);
    }
    return data;
  }

  return {
    // Only team accounts are created here (by an administrator, or once at /setup). They are marked
    // verified so a later Google sign-in with the same address links to the account instead of
    // Firebase dropping its password (Google sessions never get team access anyway).
    async createUser({ email, password, displayName }) {
      const data = await call('accounts', { email, password, displayName, emailVerified: true });
      return data.localId;
    },
    /** claims replaces the full custom-claims object; revoke invalidates existing sessions. */
    updateUser(uid, { claims, disabled, displayName, revoke, password, email } = {}) {
      const body = { localId: uid };
      if (password !== undefined) body.password = password;
      if (email !== undefined) body.email = email;
      if (claims !== undefined) body.customAttributes = JSON.stringify(claims);
      if (disabled !== undefined) body.disableUser = disabled;
      if (displayName !== undefined) body.displayName = displayName;
      if (revoke) body.validSince = String(Math.floor(Date.now() / 1000));
      return call('accounts:update', body);
    },
  };
}
