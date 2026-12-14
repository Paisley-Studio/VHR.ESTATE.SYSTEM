// First-time setup: creates the first estate administrator and seeds the estate settings, the ten
// avenues and the chat groups (one per avenue + the whole estate). Locks itself afterwards.
import { HttpError } from '../lib/http.js';
import { text, required, isEmail, auditEntry, passwordProblem } from '../lib/util.js';
import { ESTATE, AVENUES } from '../../../public/src/config/estate.js';

async function sameSecret(given, expected) {
  if (typeof given !== 'string' || !given || !expected) return false;
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, expected].map((v) => crypto.subtle.digest('SHA-256', enc.encode(v))));
  const x = new Uint8Array(a); const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export const groupChat = (avenue, now) => ({
  type: 'group', avenue: avenue.id, name: avenue.name, members: [], lastAt: now, createdAt: now,
  lastMessage: { text: `Welcome to the ${avenue.name} group 👋`, from: 'system', name: 'VHR', kind: 'system' },
});

export default function register(add) {
  add('GET', '/setup/status', async ({ db }) => {
    const [estate, sec] = await Promise.all([db.get('settings/estate'), db.get('settings/security')]);
    return { bootstrapped: Boolean(estate?.bootstrapped), disabled: sec?.setupDisabled === true };
  }, { public: true });

  add('POST', '/setup/bootstrap', async ({ db, idp, env, body }) => {
    if ((await db.get('settings/security'))?.setupDisabled) throw new HttpError(404, 'This page is not available.');
    if (!env.BOOTSTRAP_SECRET) throw new HttpError(503, 'BOOTSTRAP_SECRET is not configured on the server.');
    if (!(await sameSecret(body.secret, env.BOOTSTRAP_SECRET))) throw new HttpError(403, 'The setup secret is incorrect.');
    required(body, ['fullName', 'email', 'password'], { fullName: 'full name' });
    if (!isEmail(body.email)) throw new HttpError(400, 'Enter a valid email address.');
    if (passwordProblem(body.password)) throw new HttpError(400, passwordProblem(body.password));
    if ((await db.get('settings/estate'))?.bootstrapped) throw new HttpError(409, 'The estate is already set up. Sign in at /admin/signin.');

    const name = text(body.fullName, 100);
    const email = text(body.email, 120).toLowerCase();
    const uid = await idp.createUser({ email, password: body.password, displayName: name });
    await idp.updateUser(uid, { claims: { role: 'admin' } });
    const now = new Date(); const w = db.write;
    const { stats, ...estate } = ESTATE;
    await db.commit([
      w.set(`team/${uid}`, { uid, name, email, role: 'admin', title: 'Estate administrator', active: true, createdAt: now }),
      w.set(`profiles/${uid}`, { name, photo: '', role: 'admin', official: true, title: 'Estate administrator', avenue: '', active: true, createdAt: now }),
      w.set('settings/estate', { ...estate, stats, mpesa: { stk: false }, bootstrapped: true, updatedAt: now }),
      ...AVENUES.map((a) => w.set(`avenues/${a.id}`, { ...a, createdAt: now })),
      ...AVENUES.map((a) => w.set(`chats/group_${a.id}`, groupChat(a, now))),
      w.set('chats/group_all', groupChat({ id: 'all', name: 'Vigilance Homes Residency' }, now)),
      w.set('settings/security', { setupDisabled: true, updatedAt: now, updatedBy: name }),
      w.set(...auditEntry({ uid, name, role: 'admin' }, 'create', 'settings', 'estate', 'Estate set up: administrator, ten avenues and their chat groups')),
    ]);
    return { ok: true };
  }, { public: true });
}
