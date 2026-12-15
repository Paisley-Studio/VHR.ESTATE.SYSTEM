// Authentication.
//  - Estate team (admin / staff) and avenue admins: accounts created only by an administrator (or once
//    at /setup); email + password, then a one-time code (two-step verification, every sign-in); session
//    ends with the browser tab and after 30 minutes idle.
//  - Residents: no account to create. They sign in with the serial number the estate issued them
//    (VHR-<avenue>-<last 2 phone digits><initials>) and their phone number. The Worker checks both and
//    returns a Firebase custom token carrying their avenue, household and serial as claims.
const A = () => import('firebase/auth'); // loaded on demand (see initAuth)
import { auth, available, firestore, authService } from './firebase.js';
import { session, resetSession, isStaff, isResident } from '../core/session.js';

const listeners = new Set();
export const onSessionChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

const TEAM = ['admin', 'staff', 'avenue_admin'];

export async function loadSession(user, forceRefresh = false) {
  if (!user) { resetSession(); return; }
  const { claims } = await user.getIdTokenResult(forceRefresh);
  const provider = claims.firebase?.sign_in_provider;
  // Team roles count only for email + password sessions; resident roles only for serial sign-in tokens.
  let role = '';
  if (TEAM.includes(claims.role) && provider === 'password') role = claims.role;
  if (claims.role === 'resident' && provider === 'custom') role = 'resident';
  if (claims.role === 'gateman' && provider === 'custom') role = 'gateman';
  // Two-step verification: until this sign-in session has confirmed its code (auth_time in claim mfa),
  // a team member has no role here, and Firestore rules and the Worker refuse them too.
  let pendingRole = '';
  if (TEAM.includes(role) && !(Array.isArray(claims.mfa) && claims.mfa.includes(Number(claims.auth_time)))) { pendingRole = role; role = ''; }
  const fsdb = role ? await firestore() : null;
  const { doc, getDoc } = role ? await import('firebase/firestore') : {};
  const read = async (col) => { try { const s = await getDoc(doc(fsdb, col, user.uid)); return s.exists() ? { id: s.id, ...s.data() } : null; } catch { return null; } };
  const [member, resident, profile] = await Promise.all([
    TEAM.includes(role) ? read('team') : null,
    role === 'resident' ? read('residents') : null,
    role && role !== 'gateman' ? read('profiles') : null,
  ]);
  Object.assign(session, {
    user, uid: user.uid, email: user.email || '', role,
    avenue: claims.avenue || member?.avenue || resident?.avenue || '',
    hh: claims.hh || resident?.household || '', serial: claims.serial || resident?.serial || '',
    member, resident, profile,
    name: member?.name || resident?.name || profile?.name || claims.name || user.displayName || user.email || '',
    mfaPending: Boolean(pendingRole), pendingRole,
  });
}
export const refreshSession = () => loadSession(auth.currentUser, true);

/** Resolves when the first sign-in state (and the signed-in person's profile) is fully known. The
 *  portal and console guards wait for this; public pages do not (see initAuth). */
let markReady;
export const authReady = new Promise((resolve) => { markReady = resolve; });

/** Starts listening for sign-in changes (once). Loads Firebase Auth on first call: immediately for the
 *  portal, console and sign-in pages; just after the first paint on public pages. */
let started = false;
export function initAuth() {
  if (started) return authReady;
  started = true;
  if (!available) { markReady(); return authReady; }
  Promise.all([authService(), A()]).then(([a, { onAuthStateChanged }]) => {
    let first = true;
    onAuthStateChanged(a, async (user) => {
      try { await loadSession(user); } catch { resetSession(); }
      if (first) { first = false; markReady(); } else listeners.forEach((fn) => fn());
      watchIdle();
    });
  }).catch((e) => { console.warn('auth', e); markReady(); });
  return authReady;
}

/** Estate team and avenue admins. Returns the session: when session.mfaPending, the sign-in finishes
 *  with a verification code (see site/team-signin.js). */
export async function signIn(email, password) {
  initAuth(); await authService();
  const { setPersistence, browserSessionPersistence, signInWithEmailAndPassword } = await A();
  await setPersistence(auth, browserSessionPersistence); // shared office computers: ends with the tab
  const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
  await loadSession(user, true);
  return session;
}

/** Residents: exchange serial + phone for a custom token (Worker), then sign in with it. A device the
 *  resident has not used before gets { otp: { challenge, to, expiresIn, resendIn } } instead: finish
 *  with verifySerialCode(). */
export async function signInWithSerial(serial, phone, remember = true, { resend = false } = {}) {
  const { api } = await import('./api.js');
  const { device } = await import('./device.js');
  const r = await api.post('/auth/serial', { serial, phone, device: device(), resend });
  if (r.otp) return { otp: r };
  return residentSession(r.token, remember);
}

/** The 6-digit code from the SMS: the device is remembered and the resident signed in. */
export async function verifySerialCode(challenge, code, remember = true) {
  const { api } = await import('./api.js');
  const { device } = await import('./device.js');
  const { token } = await api.post('/auth/serial/verify', { challenge, code, device: device() });
  return residentSession(token, remember);
}

/** Signs in with a resident token from the Worker (also used after disabling another device). */
export async function residentSession(token, remember = true) {
  initAuth(); await authService();
  const { setPersistence, browserLocalPersistence, browserSessionPersistence, signInWithCustomToken, signOut } = await A();
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
  const { user } = await signInWithCustomToken(auth, token);
  await loadSession(user, true);
  if (!isResident()) { await signOut(auth); resetSession(); throw new Error('This serial number could not open a resident portal.'); }
  return session;
}

/** Estate leaders at an office door: the Worker checked serial + phone + SMS code and returned a
 *  resident token. Shared office computers: the session ends with the tab. */
export async function signInOffice(token) {
  initAuth(); await authService();
  const { setPersistence, browserSessionPersistence, signInWithCustomToken, signOut } = await A();
  await setPersistence(auth, browserSessionPersistence);
  const { user } = await signInWithCustomToken(auth, token);
  await loadSession(user, true);
  if (!isResident()) { await signOut(auth); resetSession(); throw new Error('This account could not open the office.'); }
  return session;
}

/** Gatemen: name + phone → custom token (Worker). The gate phone stays signed in. */
export async function signInGate(name, phone) {
  const { api } = await import('./api.js');
  const { token } = await api.post('/auth/gate-login', { name, phone });
  initAuth(); await authService();
  const { setPersistence, browserLocalPersistence, signInWithCustomToken } = await A();
  await setPersistence(auth, browserLocalPersistence);
  const { user } = await signInWithCustomToken(auth, token);
  await loadSession(user, true);
  return session;
}

export async function changePassword(current, next) {
  const { reauthenticateWithCredential, updatePassword, EmailAuthProvider } = await A();
  const user = auth.currentUser;
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current));
  await updatePassword(user, next);
}

export const PASSWORD_RULES = [
  ['len', 'At least 10 characters', (v) => v.length >= 10],
  ['case', 'Upper and lower case', (v) => /[a-z]/.test(v) && /[A-Z]/.test(v)],
  ['num', 'A number', (v) => /\d/.test(v)],
  ['sym', 'A symbol (e.g. ! ? # @)', (v) => /[^A-Za-z0-9]/.test(v)],
];
const COMMON = /^(password|passw0rd|qwerty|letmein|welcome|admin|vigilance|vhr|123456|iloveyou)/i;
export function passwordProblem(v = '', { email = '', name = '' } = {}) {
  const missing = PASSWORD_RULES.filter(([, , test]) => !test(v)).map(([, label]) => label.toLowerCase());
  if (missing.length) return `Needs ${missing.join(', ')}.`;
  if (COMMON.test(v)) return 'This password is too common. Choose something less guessable.';
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length > 3 && v.toLowerCase().includes(local)) return 'Do not use your email address in your password.';
  const first = String(name).split(' ')[0].toLowerCase();
  if (first.length > 3 && v.toLowerCase().includes(first)) return 'Do not use your name in your password.';
  return '';
}

// A session that can no longer be refreshed (revoked, expired, or from another environment) is signed
// out instead of breaking every request, including public ones such as sign-in and activation.
export async function idToken() {
  if (!auth?.currentUser) return null;
  try { return await auth.currentUser.getIdToken(); } catch (e) {
    if (/auth\/(invalid-refresh-token|user-token-expired|user-disabled|user-not-found|invalid-user-token)/.test(String(e?.code || e?.message))) { await signOutUser().catch(() => {}); return null; }
    throw e;
  }
}

export async function signOutUser() {
  if (auth) { const { signOut } = await A(); await signOut(auth); }
  resetSession();
}

// Team sessions end after 30 minutes without activity (residents stay signed in on their own phones).
let idleTimer = null; let idleBound = false;
function watchIdle() {
  clearTimeout(idleTimer);
  if (!isStaff()) return;
  const arm = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(async () => { if (!isStaff()) return; await signOutUser(); location.assign('/admin/signin?reason=idle'); }, 30 * 60_000);
  };
  if (!idleBound) {
    idleBound = true;
    ['pointerdown', 'keydown', 'scroll'].forEach((t) => window.addEventListener(t, () => { if (isStaff()) arm(); }, { passive: true, capture: true }));
  }
  arm();
}

export function authMessage(error) {
  const code = error?.code || '';
  if (code === 'wrong-door') return error.message;
  if (/invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login/.test(code)) return 'The email or password is incorrect.';
  if (/user-disabled/.test(code)) return 'This account has been deactivated. Please contact the estate office.';
  if (/too-many-requests/.test(code)) return 'Too many attempts. For your security, wait a few minutes and try again.';
  if (/requires-recent-login/.test(code)) return 'For your security, sign in again and retry.';
  if (/invalid-custom-token|custom-token-mismatch/.test(code)) return 'The estate sign-in service is not set up correctly yet. Please tell the estate office.';
  if (/network-request-failed/.test(code)) return 'Cannot reach the sign-in service. Check your connection.';
  return error?.message || 'Something went wrong. Please try again.';
}
