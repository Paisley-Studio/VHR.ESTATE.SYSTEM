// Residents' sign-in: serial number + phone number → Firebase custom token (claims: role, avenue,
// household, serial). One generic error for every mismatch, and the route is rate-limited per IP,
// so serial numbers cannot be probed.
//
// First-time activation: the resident enters their name (one name is enough) and the phone number the
// estate has on record; when both match a resident, the serial number(s) are sent to that phone by SMS
// (Mobilesasa). The serial is
// the one-time code: typing it in (with the phone) signs them in, and they keep using it afterwards.
// The SMS only ever goes to the number on record, so knowing someone's number reveals nothing.
import { HttpError } from '../lib/http.js';
import { text, kePhone, siteOrigin } from '../lib/util.js';
import { sendSms } from '../lib/sms.js';
import { rateLimit } from '../lib/ratelimit.js';
import { ordinal } from '../../../public/src/config/estate.js';
import { TERMS_VERSION } from '../../../public/src/config/legal.js';
import { acceptanceWrite, termsField } from './terms.js';
import { residentSignIn, deviceKey } from './devices.js';

const NOPE = 'We could not find a resident with that serial number and phone number. Check both, or contact your avenue admin.';
const masked = (p) => `0${p.slice(4, 5)}•• ••• ${p.slice(-3)}`;
const phonesOf = (r) => [r.phone, ...(r.altPhones || [])].filter(Boolean);

/** Active residents whose main or other phone number is `phone`, in households that are still active. */
async function residentsByPhone(db, phone) {
  const [main, alt] = await Promise.all([
    db.query('residents', [['phone', '==', phone]]),
    db.query('residents', [['altPhones', 'array-contains', phone]]),
  ]);
  const seen = new Set(); const out = [];
  for (const r of [...main, ...alt]) {
    if (seen.has(r.id) || r.active === false) continue;
    seen.add(r.id);
    const home = await db.get(`households/${r.household}`);
    if (home && home.status !== 'moved_out') out.push({ ...r, home });
  }
  return out;
}

// Names as written in the register vary ("SLESSOR ACHIENG/FRANCIS ODOUR", "Mr & Mrs Baraza"), so any one
// name the resident types (3+ letters; titles ignored) that appears among the resident's or the
// household's names counts as a match. The SMS still only goes to the number on record.
const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !['mrs', 'and', 'the'].includes(w));
export const nameMatches = (typed, r) => {
  const want = words(typed); if (!want.length) return false;
  const have = new Set([r.name, r.home?.headName, r.home?.sheetName, ...(r.home?.family || []).map((f) => f.name)].flatMap(words));
  return want.some((w) => have.has(w));
};

export const activationSms = (origin, list) => {
  const first = String(list[0].name).split(' ')[0];
  const lines = list.length === 1
    ? `your resident serial number is ${list[0].serial}`
    : `your serial numbers are: ${list.map((r) => `${r.serial} (House ${r.house}, ${ordinal(Number(String(r.avenue).replace(/\D/g, '')))} Ave)`).join('; ')}`;
  return `Vigilance Homes: hello ${first}, ${lines}. Enter it with this phone number at ${origin}/signin to open your portal. Do not share it.`;
};

export default function register(add) {
  add('POST', '/auth/serial', async (ctx) => {
    const { db, body } = ctx;
    const serial = text(body.serial, 20).toUpperCase().replace(/\s+/g, '');
    const phone = kePhone(body.phone);
    if (!/^VHR-\d{2}-\d{2}[A-Z]{1,3}\d?$/.test(serial) || !phone) throw new HttpError(400, NOPE);
    const idx = await db.get(`serials/${serial}`);
    const r = idx ? await db.get(`residents/${idx.rid}`) : null;
    if (!r || !phonesOf(r).includes(phone)) throw new HttpError(401, NOPE);
    if (r.active === false) throw new HttpError(403, 'This serial number has been deactivated. Please contact your avenue admin.');
    const home = await db.get(`households/${r.household}`);
    if (!home || home.status === 'moved_out') throw new HttpError(403, 'This household is no longer active in the estate register.');
    // A remembered device gets in at once; a new one first enters a code sent by SMS (routes/devices.js).
    return residentSignIn(ctx, r, phone);
  }, { public: true });

  add('POST', '/auth/activate', async ({ db, env, url, request, body }) => {
    const phone = kePhone(body.phone); const name = text(body.name, 80);
    if (!words(name).length) throw new HttpError(400, 'Enter your name as the estate knows it (one of your names is enough).');
    if (!phone) throw new HttpError(400, 'Enter your phone number, e.g. 0722 123 456.');
    if (body.terms !== TERMS_VERSION) throw new HttpError(400, 'Please tick the box to accept the Terms and Conditions and acknowledge the Privacy Notice.');
    // Per number as well as per IP: at most 3 SMS to one phone per hour.
    await rateLimit({ db, env, request }, 'activate_phone', phone);
    const list = (await residentsByPhone(db, phone)).filter((r) => nameMatches(name, r));
    if (!list.length) throw new HttpError(404, 'We could not find a resident with this name and phone number in the estate register. Try another of your names, or another number you gave the estate, or contact your avenue admin.');
    const res = await sendSms(env, db, [{ phone, name: list[0].name }], activationSms(siteOrigin(env, url), list.slice(0, 4)), 'activation');
    if (!res.sent) throw new HttpError(502, 'We found you, but the SMS could not be sent right now. Please try again in a few minutes, or contact your avenue admin.');
    const now = new Date();
    const dev = await deviceKey(body); // the device that asked: typing the serial there needs no extra code
    // Activation is where a resident first opens their account: record their acceptance of the Terms.
    await db.commit(list.flatMap((r) => [
      db.write.merge(`residents/${r.id}`, { activationSentAt: now, activationDevice: dev || null, terms: termsField(now) }),
      acceptanceWrite(db, { uid: r.id, role: 'resident', account: r.serial, channel: 'activation', at: now }),
    ])).catch(() => {});
    return { sent: true, to: masked(phone), count: list.length, name: String(list[0].name).split(' ')[0] };
  }, { public: true });
}
