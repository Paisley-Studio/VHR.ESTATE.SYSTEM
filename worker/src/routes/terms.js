// Terms and Conditions acceptance. Every acceptance is an append-only record in terms_acceptances
// (browser access: none; administrators read it through Firestore rules), and the person's own record
// (residents/{uid}.terms or team/{uid}.terms) carries the version they last accepted. Only the Worker
// writes either, so nobody can edit their own acceptance history.
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { TERMS_VERSION, PRIVACY_VERSION } from '../../../public/src/config/legal.js';
import { MFA_ROLES } from '../lib/mfa.js';

/** The write that records one acceptance. */
export function acceptanceWrite(db, { uid = '', role = '', account = '', channel, version = TERMS_VERSION, at = new Date() }) {
  return db.write.set(`terms_acceptances/${newId()}`, {
    uid, role, account: String(account).slice(0, 120), channel, version, privacyVersion: PRIVACY_VERSION, status: 'accepted', acceptedAt: at,
  });
}
export const termsField = (at = new Date()) => ({ version: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, acceptedAt: at });

export default function register(add) {
  // Signed-in residents and team members accept the current version (first time, or after a change).
  add('POST', '/me/terms', async ({ db, user, body }) => {
    if (body.version !== TERMS_VERSION) throw new HttpError(409, 'The Terms and Conditions have changed. Reload the page to read the current version.', { version: TERMS_VERSION });
    if (body.accept !== true) throw new HttpError(400, 'Tick the box to accept the Terms and Conditions.');
    const at = new Date();
    let path = '';
    if (user.role === 'resident') path = `residents/${user.uid}`;
    else if (MFA_ROLES.includes(user.role)) path = `team/${user.uid}`;
    else throw new HttpError(403, 'This account does not use the resident portal or the console.');
    await db.commit([
      db.write.merge(path, { terms: termsField(at) }),
      acceptanceWrite(db, { uid: user.uid, role: user.role, account: user.serial || user.email, channel: 'portal', at }),
    ]);
    return { ok: true, version: TERMS_VERSION };
  }, { authed: true });
}
