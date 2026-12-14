// Copies every Firestore document (and sub-collection) from one Firebase project to another, as is.
//   node tools/copy-firestore.mjs <source-service-account.json> <target-service-account.json> [--dry]
// Documents keep their ids and fields; existing documents in the target with the same path are overwritten.
// rate_limits is skipped (short-lived counters). Writes go in batches of 400.
import fs from 'node:fs';
import { getAccessToken } from '../worker/src/lib/google.js';

const [srcFile, dstFile] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dry = process.argv.includes('--dry');
if (!srcFile || !dstFile) { console.error('Usage: node tools/copy-firestore.mjs <source-sa.json> <target-sa.json> [--dry]'); process.exit(1); }
const SKIP = new Set(['rate_limits']);
// Big flat collections: only their first few documents are checked for sub-collections (all, if one has any).
const BIG = new Set(['bills', 'payments', 'residents', 'serials', 'households', 'profiles']);

const side = async (file) => {
  const sa = fs.readFileSync(file, 'utf8'); const pid = JSON.parse(sa).project_id;
  const token = await getAccessToken({ FIREBASE_PROJECT_ID: pid, FIREBASE_SERVICE_ACCOUNT: sa });
  return { pid, token, root: `projects/${pid}/databases/(default)/documents` };
};
const src = await side(srcFile); const dst = await side(dstFile);
console.log(`Copying ${src.pid} → ${dst.pid}${dry ? ' (dry run)' : ''}`);

const api = async (s, path, body, method = 'POST') => {
  for (let i = 0; ; i++) {
    const r = await fetch(`https://firestore.googleapis.com/v1/${path}`, { method, headers: { authorization: `Bearer ${s.token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    if (i < 4 && (r.status === 429 || r.status >= 500)) { await new Promise((ok) => { setTimeout(ok, 1500 * (i + 1)); }); continue; }
    throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  }
};
const collections = async (parent) => (await api(src, `${parent}:listCollectionIds`, { pageSize: 500 })).collectionIds || [];
async function* docs(parent, col) {
  let pageToken = '';
  do {
    const j = await api(src, `${parent}/${col}?pageSize=300&showMissing=true${pageToken ? `&pageToken=${pageToken}` : ''}`, null, 'GET');
    for (const d of j.documents || []) yield d;
    pageToken = j.nextPageToken || '';
  } while (pageToken);
}

let queue = []; let written = 0; const counts = {};
const flush = async () => {
  if (!queue.length) return;
  if (!dry) {
    const r = await api(dst, `projects/${dst.pid}/databases/(default)/documents:batchWrite`, { writes: queue });
    const bad = (r.status || []).filter((x) => x.code);
    if (bad.length) throw new Error(`${bad.length} writes failed: ${JSON.stringify(bad[0])}`);
  }
  written += queue.length; queue = [];
  process.stdout.write(`\r${written} documents written`);
};

async function copy(parent, col, label, deep) {
  let n = 0;
  for await (const d of docs(parent, col)) {
    // A "missing" document only holds sub-collections (e.g. a chat's messages): copy those, not an empty doc.
    if (d.createTime) { queue.push({ update: { name: d.name.replace(src.root, dst.root), fields: d.fields || {} } }); n += 1; }
    if (queue.length >= 400) await flush();
    if (!BIG.has(col) || deep.all || n <= 3) {
      const subs = await collections(d.name);
      if (subs.length) deep.all = true;
      for (const s of subs) await copy(d.name, s, `${label}/*/${s}`, {});
    }
  }
  counts[label] = (counts[label] || 0) + n;
}

for (const col of await collections(src.root)) if (!SKIP.has(col)) await copy(src.root, col, col, {});
await flush();
console.log('\n', counts);
