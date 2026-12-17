// Vigilance Homes Residency API on Cloudflare Workers (served at /api/* through Pages Functions).
// Every protected operation is authorised from the caller's verified Firebase ID token.
//
// Route options:  public · optionalAuth · authed · resident · staff (estate team or avenue admin)
//                 team (any team role, even before two-step verification, with mfaExempt) · mfaExempt
//                 estate (estate team only) · admin · raw (handler reads the body itself)
// Routes listed in RATE are rate-limited per IP (the estate team is exempt).
import { HttpError, json, readJson, checkOrigin } from './lib/http.js';
import { createFirestore } from './lib/firestore.js';
import { createIdentity } from './lib/identity.js';
import { verifyIdToken, isStaff, isEstate, isAdmin, isResident } from './lib/auth.js';
import { emulatorHost } from './lib/google.js';
import { rateLimit } from './lib/ratelimit.js';
import { mpesaReady } from './lib/mpesa.js';
import { smsReady } from './lib/sms.js';
import setup from './routes/setup.js';
import authRoutes from './routes/auth.js';
import accounts from './routes/accounts.js';
import residents from './routes/residents.js';
import applications from './routes/applications.js';
import onboarding from './routes/onboarding.js';
import finance from './routes/finance.js';
import reports from './routes/reports.js';
import comms from './routes/comms.js';
import media from './routes/media.js';
import assistant from './routes/assistant.js';
import bank from './routes/bank.js';
import notifyRoutes from './routes/notify.js';
import gate from './routes/gate.js';
import mfa from './routes/mfa.js';
import terms from './routes/terms.js';
import offices, { actAsOffice } from './routes/offices.js';
import recon from './routes/recon.js';
import ledgerEdit from './routes/ledger-edit.js';
import opening from './routes/opening.js';
import devices, { assertDevice } from './routes/devices.js';
import { MFA_ROLES } from './lib/mfa.js';
import { pushReady } from './lib/push.js';

const RATE = {
  'POST /auth/serial': 'lookup',
  'POST /auth/activate': 'activate',
  'POST /auth/serial/verify': 'lookup',
  'POST /auth/gate-login': 'lookup',
  'POST /applications': 'inquiry',
  'POST /applications/status': 'lookup',
  'GET /join/:token': 'lookup',
  'POST /join/:token': 'inquiry',
  'POST /enquiries': 'inquiry',
  'POST /setup/bootstrap': 'setup',
  'POST /files/:kind': 'upload',
  'POST /complaints': 'message',
  'POST /visitors': 'message',
  'POST /pay/stk': 'manage',
  'POST /pay/code': 'manage',
  'POST /me/profile': 'profile',
  'POST /assistant': 'inquiry',
  'POST /notify/chat': 'poll',
  'POST /push/subscribe': 'profile',
  'POST /auth/office/start': 'lookup',
  'POST /pay/submit': 'manage',
  'POST /pay/:id/resubmit': 'manage',
};

const routes = [];
const add = (method, pattern, handler, opts = {}) => routes.push({
  method, key: `${method} ${pattern}`, handler, opts: { ...opts, limit: RATE[`${method} ${pattern}`] },
  re: new RegExp(`^/api${pattern.replace(/\*(\w+)/g, '(?<$1>.+)').replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
});
[setup, authRoutes, mfa, terms, offices, recon, ledgerEdit, opening, devices, accounts, residents, applications, onboarding, finance, reports, comms, media, assistant, bank, notifyRoutes, gate].forEach((register) => register(add));

add('GET', '/health', async ({ env }) => ({
  ok: true,
  projectId: env.FIREBASE_PROJECT_ID,
  emulator: Boolean(emulatorHost(env, 'FIRESTORE_EMULATOR_HOST')),
  credentials: Boolean(env.FIREBASE_SERVICE_ACCOUNT) || Boolean(emulatorHost(env, 'FIRESTORE_EMULATOR_HOST')),
  storage: Boolean(env.MEDIA), mpesa: mpesaReady(env), sms: smsReady(env), push: pushReady(env),
}), { public: true });

export async function handle(request, env, ctx = {}) {
  const url = new URL(request.url);
  try {
    if (!env.FIREBASE_PROJECT_ID) throw new HttpError(503, 'Server is not configured: FIREBASE_PROJECT_ID is not set.');
    // Safaricom's servers call the M-Pesa callbacks without an Origin; everything else must be same-site.
    if (!url.pathname.startsWith('/api/mpesa/')) checkOrigin(request, url);
    let params = null;
    const route = routes.find((r) => {
      if (r.method !== request.method) return false;
      const m = r.re.exec(url.pathname);
      if (m) params = { ...(m.groups || {}) };
      return Boolean(m);
    });
    if (!route) throw new HttpError(404, 'Unknown API route.');
    for (const k of Object.keys(params)) { try { params[k] = decodeURIComponent(params[k]); } catch { /* keep raw */ } }

    const { opts } = route;
    let user = null;
    if (!opts.public) {
      const hasToken = (request.headers.get('authorization') || '').startsWith('Bearer ');
      if (opts.optionalAuth && !hasToken) user = null;
      else user = await verifyIdToken(request, env);
      // Two-step verification: a team session that has not entered its code reaches only the MFA routes
      // (and public routes as an anonymous visitor).
      if (user && MFA_ROLES.includes(user.role) && !user.mfaOk && !opts.mfaExempt) {
        if (opts.optionalAuth) user = null;
        else throw new HttpError(401, 'Enter the verification code we sent you to finish signing in.', { mfaRequired: true });
      }
      // Estate leaders: a resident acting for their office (header x-office) gets estate-team powers on
      // the routes that office may use (config/offices.js), re-checked against their positions every call.
      const office = request.headers.get('x-office') || '';
      if (user?.role === 'resident') await assertDevice(createFirestore(env), user);
      if (office && user?.role === 'resident') user = await actAsOffice(createFirestore(env), user, office, route.key);
      if (opts.team && !(user && MFA_ROLES.includes(user.role))) throw new HttpError(403, 'Estate team accounts only.');
      if (opts.authed && !user.role) throw new HttpError(403, 'Your account has no access yet.');
      if (opts.resident && !isResident(user)) throw new HttpError(403, 'Residents only. Sign in with your serial number.');
      if (opts.staff && !isStaff(user)) throw new HttpError(403, 'Estate team access only.');
      if (opts.estate && !isEstate(user)) throw new HttpError(403, 'Estate officials only.');
      if (opts.admin && !isAdmin(user)) throw new HttpError(403, 'Estate administrators only.');
    }
    const db = createFirestore(env);
    if (opts.limit && !isEstate(user)) await rateLimit({ db, env, request }, opts.limit);
    const c = {
      env, url, params, request, user,
      db, idp: createIdentity(env),
      body: opts.raw ? {} : await readJson(request),
      waitUntil: (p) => (ctx.waitUntil ? ctx.waitUntil(p) : p),
    };
    const result = await route.handler(c);
    return result instanceof Response ? result : json(result);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, ...e.data }, e.status);
    console.error(`${request.method} ${url.pathname}`, e);
    return json({ error: 'Unexpected server error. Nothing was changed; please try again.' }, 500);
  }
}

export default { fetch: handle };
