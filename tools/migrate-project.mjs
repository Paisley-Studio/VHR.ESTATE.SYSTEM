// Copy everything from one Firebase project to another, unchanged:
//   Firestore (every collection, every document, chat sub-collections, exact field types)
//   Authentication users (same uids, same passwords, same custom claims)
//
//   node tools/migrate-project.mjs <old-sa.json> <new-sa.json> [auth|firestore|all]
//
// Firestore is copied with the REST API: the raw typed fields are written as they were read, so
// timestamps, numbers, maps and arrays come across exactly. The copy is resumable: progress is
// kept in tools/.migrate-state.json, so if the old (Spark) project runs out of reads half way,
// run the same command again after the quota resets and it carries on where it stopped.
import fs from 'node:fs';
import crypto from 'node:crypto';

const [oldPath, newPath, what = 'all'] = process.argv.slice(2);
if (!oldPath || !newPath) { console.error('usage: node tools/migrate-project.mjs <old-sa.json> <new-sa.json> [auth|firestore|all]'); process.exit(1); }
const readSa = (p) => { let t = fs.readFileSync(p, 'utf8').trim(); const m = t.match(/^FIREBASE_SERVICE_ACCOUNT=(.*)$/m); if (m) { t = m[1].trim(); if (/^['"]/.test(t)) t = t.slice(1, -1); } return JSON.parse(t); };
const OLD = readSa(oldPath), NEW = readSa(newPath);
const STATE = new URL('./.migrate-state.json', import.meta.url);
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { done: [], cursor: {}, copied: 0 };
const save = () => fs.writeFileSync(STATE, JSON.stringify(state, null, 1));

const tokens = new Map();
async function token(sa) {
  const c = tokens.get(sa.client_email);
  if (c && c.exp > Date.now() + 60e3) return c.tok;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: sa.token_uri, iat: now, exp: now + 3600 })}`;
  const sig = crypto.createSign('RSA-SHA256').update(body).sign(sa.private_key, 'base64url');
  const r = await fetch(sa.token_uri, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${body}.${sig}` });
  const j = await r.json();
  if (!j.access_token) throw new Error('token: ' + JSON.stringify(j));
  tokens.set(sa.client_email, { tok: j.access_token, exp: Date.now() + j.expires_in * 1000 });
  return j.access_token;
}
async function call(sa, url, opt = {}) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { ...opt, headers: { authorization: `Bearer ${await token(sa)}`, 'content-type': 'application/json', ...(opt.headers || {}) } });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const quota = r.status === 429 && /quota/i.test(j.error?.message || '');
    if (quota && sa === OLD) { save(); console.error(`\nThe old project is out of reads for today (copied ${state.copied} documents so far). Run the same command again after 11:00 Nairobi time to continue.`); process.exit(2); }
    if ((r.status === 429 || r.status >= 500) && i < 6) { await new Promise((s) => setTimeout(s, 1000 * 2 ** i)); continue; }
    throw new Error(`${r.status} ${url}\n${JSON.stringify(j).slice(0, 600)}`);
  }
}

// ---------- Firestore ----------
const root = (sa) => `projects/${sa.project_id}/databases/(default)/documents`;
const FS = 'https://firestore.googleapis.com/v1/';
const swapRefs = (fields) => JSON.parse(JSON.stringify(fields).split(`projects/${OLD.project_id}/databases/`).join(`projects/${NEW.project_id}/databases/`));

async function collectionIds(parent) {
  const out = []; let pageToken;
  do {
    const j = await call(OLD, `${FS}${parent}:listCollectionIds`, { method: 'POST', body: JSON.stringify({ pageSize: 300, pageToken }) });
    out.push(...(j.collectionIds || [])); pageToken = j.nextPageToken;
  } while (pageToken);
  return out;
}

async function writeAll(docs) {
  for (let i = 0; i < docs.length; i += 400) {
    const writes = docs.slice(i, i + 400).map((d) => ({ update: { name: d.name.replace(root(OLD), root(NEW)), fields: swapRefs(d.fields || {}) } }));
    const j = await call(NEW, `${FS}${root(NEW)}:batchWrite`, { method: 'POST', body: JSON.stringify({ writes }) });
    const bad = (j.status || []).filter((s) => s.code);
    if (bad.length) throw new Error('write failed: ' + JSON.stringify(bad[0]));
  }
}

async function copyCollection(parent, id) {
  const key = `${parent.slice(root(OLD).length) || '/'}${id}`;
  if (state.done.includes(key)) return;
  let pageToken = state.cursor[key]; let n = 0; const withSubs = [];
  do {
    const q = new URLSearchParams({ pageSize: '300', showMissing: 'true' }); if (pageToken) q.set('pageToken', pageToken);
    const j = await call(OLD, `${FS}${parent}/${id}?${q}`);
    const docs = j.documents || [];
    await writeAll(docs.filter((d) => d.fields || d.createTime));
    if (id === 'chats' || docs.some((d) => !d.createTime)) withSubs.push(...docs.map((d) => d.name));
    n += docs.length; state.copied += docs.filter((d) => d.createTime).length;
    pageToken = j.nextPageToken; state.cursor[key] = pageToken; save();
    process.stdout.write(`\r  ${key}: ${n}   `);
  } while (pageToken);
  for (const name of withSubs) for (const sub of await collectionIds(name)) await copyCollection(name, sub);
  state.done.push(key); delete state.cursor[key]; save();
  process.stdout.write('\n');
}

async function firestore() {
  console.log(`Firestore: ${OLD.project_id} -> ${NEW.project_id}`);
  for (const id of await collectionIds(root(OLD))) await copyCollection(root(OLD), id);
  console.log(`Firestore done: ${state.copied} documents copied.`);
}

// ---------- Authentication ----------
const IT = 'https://identitytoolkit.googleapis.com/';
async function auth() {
  console.log(`Auth users: ${OLD.project_id} -> ${NEW.project_id}`);
  const cfg = await call(OLD, `${IT}admin/v2/projects/${OLD.project_id}/config`);
  const h = cfg.signIn?.hashConfig || {};
  let pageToken, total = 0;
  do {
    const q = new URLSearchParams({ maxResults: '500' }); if (pageToken) q.set('nextPageToken', pageToken);
    const j = await call(OLD, `${IT}v1/projects/${OLD.project_id}/accounts:batchGet?${q}`);
    const users = (j.users || []).map((u) => ({
      localId: u.localId, email: u.email, emailVerified: u.emailVerified, displayName: u.displayName, photoUrl: u.photoUrl,
      phoneNumber: u.phoneNumber, disabled: u.disabled, passwordHash: u.passwordHash, salt: u.salt,
      customAttributes: u.customAttributes, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt,
      providerUserInfo: (u.providerUserInfo || []).filter((p) => p.providerId !== 'password' && p.providerId !== 'phone'),
    }));
    if (users.length) {
      const r = await call(NEW, `${IT}v1/projects/${NEW.project_id}/accounts:batchCreate`, { method: 'POST', body: JSON.stringify({
        users, hashAlgorithm: h.algorithm || 'SCRYPT', signerKey: h.signerKey, saltSeparator: h.saltSeparator, rounds: h.rounds, memoryCost: h.memoryCost, allowOverwrite: true,
      }) });
      for (const e of r.error || []) console.error('  user', users[e.index]?.email || users[e.index]?.localId, e.message);
    }
    total += users.length; pageToken = j.nextPageToken;
  } while (pageToken);
  console.log(`Auth done: ${total} users.`);
}

if (what === 'auth' || what === 'all') await auth();
if (what === 'firestore' || what === 'all') await firestore();
