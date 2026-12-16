// Files in the Cloudflare R2 bucket (binding MEDIA): profile and family photos, chat attachments
// (photos, videos, voice notes, documents), complaint photos and estate documents. Stored under
// u/<kind>/<year>/<random id>-<name>; addresses are unguessable. Served with range support so voice
// notes and videos can seek, and with a sandboxing CSP so nothing uploaded can run as a page.
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { isStaff, isResident, isEstate } from '../lib/auth.js';

const KINDS = ['chat', 'profile', 'family', 'complaint', 'document', 'receipt', 'proof', 'statement', 'website'];
const TYPES = {
  'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image', 'image/gif': 'image', 'image/avif': 'image', 'image/heic': 'image',
  'video/mp4': 'video', 'video/webm': 'video', 'video/quicktime': 'video',
  'audio/webm': 'audio', 'audio/ogg': 'audio', 'audio/mp4': 'audio', 'audio/mpeg': 'audio', 'audio/aac': 'audio', 'audio/x-m4a': 'audio',
  'application/pdf': 'doc', 'text/plain': 'doc', 'text/csv': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'doc', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'doc',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'doc', 'application/msword': 'doc', 'application/vnd.ms-excel': 'doc',
};
const MAX = { image: 12, video: 95, audio: 25, doc: 25 }; // MB (Cloudflare's request limit is 100 MB)
const safe = (name) => String(name || 'file').replace(/[^\w.\-]+/g, '_').replace(/^[_.]+/, '').slice(-80) || 'file';
const bytes = (data, a, b) => new Uint8Array(data.slice(a, b));
const ascii = (data, a, b) => new TextDecoder().decode(bytes(data, a, b));

/** The content must really be what its type claims ("magic bytes"). */
function matches(type, data) {
  const h = bytes(data, 0, 12);
  const is = (...sig) => sig.every((x, i) => h[i] === x);
  if (type === 'image/jpeg') return is(0xFF, 0xD8, 0xFF);
  if (type === 'image/png') return is(0x89, 0x50, 0x4E, 0x47);
  if (type === 'image/gif') return is(0x47, 0x49, 0x46, 0x38);
  if (type === 'image/webp') return ascii(data, 0, 4) === 'RIFF' && ascii(data, 8, 12) === 'WEBP';
  if (/^(image\/(avif|heic)|video\/(mp4|quicktime)|audio\/(mp4|x-m4a|aac))$/.test(type)) return ascii(data, 4, 8) === 'ftyp' || (type === 'audio/aac' && h[0] === 0xFF);
  if (type === 'video/webm' || type === 'audio/webm') return is(0x1A, 0x45, 0xDF, 0xA3);
  if (type === 'audio/ogg') return ascii(data, 0, 4) === 'OggS';
  if (type === 'audio/mpeg') return ascii(data, 0, 3) === 'ID3' || (h[0] === 0xFF && (h[1] & 0xE0) === 0xE0);
  if (type === 'application/pdf') return ascii(data, 0, 4) === '%PDF';
  if (/openxmlformats/.test(type)) return is(0x50, 0x4B, 0x03, 0x04);
  if (type === 'application/msword' || type === 'application/vnd.ms-excel') return is(0xD0, 0xCF, 0x11, 0xE0);
  if (type === 'text/plain' || type === 'text/csv') return !bytes(data, 0, 512).some((b) => b === 0);
  return false;
}

function bucket(env) {
  if (!env.MEDIA) throw new HttpError(503, 'File storage is not configured: bind an R2 bucket as MEDIA in wrangler.toml.');
  return env.MEDIA;
}

export default function register(add) {
  add('POST', '/files/:kind', async ({ env, request, params, user }) => {
    if (!KINDS.includes(params.kind)) throw new HttpError(404, 'Unknown upload type.');
    if (!isResident(user) && !isStaff(user)) throw new HttpError(403, 'Sign in to upload files.');
    if (params.kind === 'document' && !isStaff(user)) throw new HttpError(403, 'Only the estate team uploads estate documents.');
    if (params.kind === 'statement' && !isEstate(user)) throw new HttpError(403, 'Only the estate team uploads bank statements.');
    if (params.kind === 'website' && !isEstate(user)) throw new HttpError(403, 'Only the estate team changes the website.');
    const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const cls = TYPES[type];
    if (!cls) throw new HttpError(415, 'This file type is not supported. Send photos, videos, voice notes, PDFs or Office documents.');
    if (['profile', 'family', 'complaint', 'website'].includes(params.kind) && cls !== 'image') throw new HttpError(415, 'Please choose a photo.');
    if (params.kind === 'proof' && !['image', 'doc'].includes(cls)) throw new HttpError(415, 'Send a screenshot or PDF of the M-Pesa message.');
    if (params.kind === 'statement' && cls !== 'doc') throw new HttpError(415, 'Upload the statement as CSV, Excel or PDF.');
    const limit = MAX[cls] * 1048576;
    if (Number(request.headers.get('content-length') || 0) > limit) throw new HttpError(413, `That file is too large (max ${MAX[cls]} MB).`);
    const data = await request.arrayBuffer();
    if (!data.byteLength) throw new HttpError(400, 'The file is empty.');
    if (data.byteLength > limit) throw new HttpError(413, `That file is too large (max ${MAX[cls]} MB).`);
    if (!matches(type, data)) throw new HttpError(415, 'The file content does not match its type.');
    let name = 'file'; try { name = safe(decodeURIComponent(request.headers.get('x-file-name') || 'file')); } catch { /* default */ }
    const key = `u/${params.kind}/${new Date().getUTCFullYear()}/${newId()}${newId()}-${name}`;
    await bucket(env).put(key, data, { httpMetadata: { contentType: type, ...(cls === 'doc' ? { contentDisposition: `inline; filename="${name}"` } : {}) }, customMetadata: { by: user.uid } });
    return { url: `/api/files/${key}`, name, type, size: data.byteLength };
  }, { authed: true, raw: true });

  add('GET', '/files/*key', async ({ env, params, request }) => {
    if (!/^(u|site)\//.test(params.key) || params.key.includes('..')) throw new HttpError(404, 'Not found.');
    const range = request.headers.get('range');
    const obj = await bucket(env).get(params.key, range ? { range: request.headers } : undefined);
    if (!obj) return new Response('Not found', { status: 404 });
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('etag', obj.httpEtag);
    headers.set('accept-ranges', 'bytes');
    headers.set('x-content-type-options', 'nosniff');
    headers.set('content-security-policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
    headers.set('cache-control', 'private, max-age=31536000, immutable');
    if (!range && request.headers.get('if-none-match') === obj.httpEtag) return new Response(null, { status: 304, headers });
    if (range && obj.range) {
      const start = obj.range.offset ?? 0; const len = obj.range.length ?? (obj.size - start);
      headers.set('content-range', `bytes ${start}-${start + len - 1}/${obj.size}`);
      headers.set('content-length', String(len));
      return new Response(obj.body, { status: 206, headers });
    }
    return new Response(obj.body, { headers });
  }, { public: true });
}
