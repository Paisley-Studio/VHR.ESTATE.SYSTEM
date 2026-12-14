// Firebase initialisation (Auth + Firestore + Analytics). Files live in Cloudflare R2, through the Worker.
// The Firestore SDK is large, so it is loaded only when a page needs it (portal, console, chat,
// receipts): call `await firestore()` first. Public pages read their content over REST instead.
import { initializeApp } from 'firebase/app';
import { firebaseConfig, emulators } from '../config/firebase.config.js';

const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

export const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
export const usingEmulators = isLocal && emulators.enabled;
export const available = configured || usingEmulators;

export let app = null;
export let auth = null;
export let db = null;

if (available) {
  app = initializeApp(usingEmulators ? { apiKey: 'demo-emulator-key', projectId: emulators.projectId } : firebaseConfig);
}

let authLoading = null;
/** Loads and starts Firebase Auth once (also large, so not part of the first paint of public pages). */
export function authService() {
  if (!available) return Promise.resolve(null);
  authLoading ||= import('firebase/auth').then(({ getAuth, connectAuthEmulator }) => {
    auth = getAuth(app);
    if (usingEmulators) connectAuthEmulator(auth, emulators.auth, { disableWarnings: true });
    return auth;
  });
  return authLoading;
}

let loading = null;
/** Loads and starts Firestore once; resolves to the database handle (also exported live as `db`). */
export function firestore() {
  if (!available) return Promise.resolve(null);
  loading ||= import('firebase/firestore').then(({ getFirestore, connectFirestoreEmulator }) => {
    db = getFirestore(app);
    if (usingEmulators) connectFirestoreEmulator(db, ...emulators.firestore);
    return db;
  });
  return loading;
}

/** Google Analytics for the public website (loaded after first paint, never in admin, never locally). */
export async function startAnalytics() {
  if (!configured || usingEmulators || isLocal || !firebaseConfig.measurementId || startAnalytics.done) return;
  startAnalytics.done = true;
  try {
    const { getAnalytics, isSupported } = await import('firebase/analytics');
    if (await isSupported()) getAnalytics(app);
  } catch (e) { console.warn('analytics', e); }
}
