// M-Pesa Daraja: OAuth token and Lipa na M-Pesa Online (STK push). Results arrive at the callback
// route (routes/finance.js), protected by a secret in its path.
import { HttpError } from './http.js';

const base = (env) => (env.MPESA_ENV === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke');
export const mpesaReady = (env) => Boolean(env.MPESA_CONSUMER_KEY && env.MPESA_CONSUMER_SECRET && env.MPESA_SHORTCODE && env.MPESA_PASSKEY && env.MPESA_CALLBACK_SECRET);

let tok = { value: '', exp: 0 };
async function token(env) {
  if (tok.value && tok.exp > Date.now() + 30_000) return tok.value;
  const res = await fetch(`${base(env)}/oauth/v1/generate?grant_type=client_credentials`, { headers: { authorization: `Basic ${btoa(`${env.MPESA_CONSUMER_KEY}:${env.MPESA_CONSUMER_SECRET}`)}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new HttpError(502, 'M-Pesa is not reachable right now. Please try again or pay to the paybill.');
  tok = { value: data.access_token, exp: Date.now() + Number(data.expires_in || 3599) * 1000 };
  return tok.value;
}

const stamp = () => {
  const d = new Date(Date.now() + 3 * 3600_000); // Nairobi time, as Daraja expects
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
};

/** Sends the PIN prompt to `phone` (+2547…). Returns { checkoutId, merchantId }. */
export async function stkPush(env, { phone, amount, account, description, origin }) {
  if (!mpesaReady(env)) throw new HttpError(503, 'The M-Pesa prompt is not set up yet. Please pay to the paybill and enter your M-Pesa code.');
  const ts = stamp();
  const res = await fetch(`${base(env)}/mpesa/stkpush/v1/processrequest`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await token(env)}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      BusinessShortCode: env.MPESA_SHORTCODE, Password: btoa(`${env.MPESA_SHORTCODE}${env.MPESA_PASSKEY}${ts}`), Timestamp: ts,
      TransactionType: env.MPESA_TYPE || 'CustomerPayBillOnline', Amount: Math.ceil(amount), PartyA: phone.replace('+', ''), PartyB: env.MPESA_SHORTCODE,
      PhoneNumber: phone.replace('+', ''), CallBackURL: `${origin}/api/mpesa/callback/${env.MPESA_CALLBACK_SECRET}`,
      AccountReference: String(account).slice(0, 12), TransactionDesc: String(description).slice(0, 13),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ResponseCode !== '0') throw new HttpError(502, data.errorMessage || data.CustomerMessage || 'M-Pesa did not accept the request. Check the phone number and try again.');
  return { checkoutId: data.CheckoutRequestID, merchantId: data.MerchantRequestID };
}
