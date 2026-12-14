// Email delivery for one-time sign-in codes. No email provider is configured for Vigilance Homes yet:
// until RESEND_API_KEY and MAIL_FROM are set (Cloudflare Pages secrets), email codes are simply not
// offered and nothing is sent. Resend (https://resend.com) is used because it is a plain HTTPS API that
// works from a Worker; MAIL_FROM must be an address on a domain verified with the provider.
// Message bodies are never stored or logged.
export const mailReady = (env) => Boolean(env.RESEND_API_KEY && env.MAIL_FROM);

export async function sendMail(env, { to, subject, text }) {
  if (!mailReady(env)) return { sent: false, reason: 'not_configured' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }),
    });
    return res.ok ? { sent: true } : { sent: false, reason: `provider_${res.status}` };
  } catch {
    return { sent: false, reason: 'network' };
  }
}
