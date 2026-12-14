// SMS. Every message is recorded in sms_outbox, sent or not, so nothing is lost.
//
// Providers, in order:
//   1. Mobilesasa through the SMS relay Worker (the same channel NEWL NEXUS uses): POST
//      { phone: '2547…', message, senderId } → { ok, data }. On by default (SMS_RELAY_URL overrides the
//      address, SMS_SENDER_ID the sender, SMS_RELAY=off switches it off). When SMS_WEBHOOK_SECRET is set
//      (a Standard Webhooks "whsec_…" secret), each request is signed with webhook-id /
//      webhook-timestamp / webhook-signature headers.
//   2. Africa's Talking, when AT_USERNAME and AT_API_KEY are set (takes precedence).
// Without either, the record is kept as "not_configured" and the office can follow up by hand.
import { newId } from './firestore.js';

const DEFAULT_RELAY = 'https://newl-sms.manchamdevelopers.workers.dev';
// A Worker request may make a limited number of outgoing calls; bulk sends beyond this are recorded
// as "queued" for the office instead of failing half-way.
const RELAY_MAX_PER_REQUEST = 30;

export const relayUrl = (env) => (env.SMS_RELAY === 'off' ? '' : env.SMS_RELAY_URL || DEFAULT_RELAY);
export const smsReady = (env) => Boolean((env.AT_USERNAME && env.AT_API_KEY) || relayUrl(env));
const atEndpoint = (env) => (env.AT_USERNAME === 'sandbox' ? 'https://api.sandbox.africastalking.com/version1/messaging' : 'https://api.africastalking.com/version1/messaging');

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
async function signature(secret, id, ts, body) {
  const raw = String(secret).replace(/^whsec_/, '');
  let keyBytes;
  try { keyBytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)); } catch { keyBytes = new TextEncoder().encode(raw); }
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `v1,${b64(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`)))}`;
}

async function relaySend(env, phone, message) {
  const body = JSON.stringify({ phone: phone.replace(/^\+/, ''), message, senderId: env.SMS_SENDER_ID || 'MOBILESASA' });
  const headers = { 'content-type': 'application/json' };
  if (env.SMS_WEBHOOK_SECRET) {
    const id = `msg_${newId()}`; const ts = String(Math.floor(Date.now() / 1000));
    Object.assign(headers, { 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': await signature(env.SMS_WEBHOOK_SECRET, id, ts, body) });
  }
  const res = await fetch(relayUrl(env), { method: 'POST', headers, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(String(data.error || `SMS relay error ${res.status}`).slice(0, 200));
  return data;
}

/**
 * recipients: [{ phone: '+2547…', name }] · Returns { sent, queued, failed }.
 * Messages longer than 160 characters are sent as multi-part SMS by the provider.
 */
export async function sendSms(env, db, recipients, message, kind = 'notice') {
  const list = recipients.filter((r) => r?.phone).filter((r, i, a) => a.findIndex((x) => x.phone === r.phone) === i);
  if (!list.length) return { sent: 0, queued: 0, failed: 0 };
  const text = String(message).slice(0, 459);
  const results = new Map(list.map((r) => [r.phone, { status: 'not_configured', error: '' }]));
  let provider = '';
  if (env.AT_USERNAME && env.AT_API_KEY) {
    provider = 'africastalking';
    try {
      for (let i = 0; i < list.length; i += 400) {
        const body = new URLSearchParams({ username: env.AT_USERNAME, to: list.slice(i, i + 400).map((r) => r.phone).join(','), message: text });
        if (env.AT_SENDER_ID) body.set('from', env.AT_SENDER_ID);
        const res = await fetch(atEndpoint(env), { method: 'POST', headers: { apiKey: env.AT_API_KEY, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' }, body });
        if (!res.ok) throw new Error(`SMS provider error ${res.status}`);
      }
      list.forEach((r) => results.set(r.phone, { status: 'sent', error: '' }));
    } catch (e) { list.forEach((r) => results.set(r.phone, { status: 'failed', error: String(e.message || e).slice(0, 200) })); }
  } else if (relayUrl(env)) {
    provider = 'mobilesasa';
    const now = list.slice(0, RELAY_MAX_PER_REQUEST);
    list.slice(RELAY_MAX_PER_REQUEST).forEach((r) => results.set(r.phone, { status: 'queued', error: 'Too many recipients for one request: send again from the outbox.' }));
    for (let i = 0; i < now.length; i += 5) {
      await Promise.all(now.slice(i, i + 5).map(async (r) => {
        try { await relaySend(env, r.phone, text); results.set(r.phone, { status: 'sent', error: '' }); } catch (e) { results.set(r.phone, { status: 'failed', error: String(e.message || e).slice(0, 200) }); }
      }));
    }
  }
  const at = new Date();
  const count = (s) => list.filter((r) => results.get(r.phone).status === s).length;
  // OTP-style messages (serial numbers, sign-in codes) are never stored in full in the outbox.
  const stored = kind === 'activation'
    ? text.replace(/VHR-\d{2}-\d{2}[A-Z]{1,3}\d?/g, 'VHR-••-••••')
    : kind === 'otp' ? text.replace(/\d{4,8}/g, '••••••') : text;
  const docs = list.length <= 25
    ? list.map((r) => db.write.set(`sms_outbox/${newId()}`, { to: r.phone, name: r.name || '', text: stored, kind, provider, ...results.get(r.phone), count: 1, createdAt: at }))
    : [db.write.set(`sms_outbox/${newId()}`, { to: `${list.length} recipients`, name: list.slice(0, 3).map((r) => r.name).join(', '), text: stored, kind, provider, status: count('sent') === list.length ? 'sent' : count('sent') ? 'partial' : 'failed', error: `${count('sent')} sent, ${count('failed')} failed, ${count('queued')} queued`, count: list.length, createdAt: at })];
  await db.commit(docs).catch(() => {});
  return { sent: count('sent'), queued: count('queued') + count('not_configured'), failed: count('failed') };
}
