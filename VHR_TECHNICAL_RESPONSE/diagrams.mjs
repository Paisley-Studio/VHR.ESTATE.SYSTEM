// SVG diagrams for the response (brand palette). Used by build.mjs.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const NAVY = '#01406D'; const TEAL = '#01B4BA'; const ICE = '#E3F7F8'; const ORANGE = '#FF7A0F'; const INK = '#0B2236';
// Title and sub-lines are centred as a group, so every line stays inside the box.
const box = (x, y, w, h, title, sub = '', fill = '#fff', stroke = NAVY, tc = INK) => {
  const lines = sub ? sub.split('\n') : [];
  const ty = y + h / 2 - (lines.length * 14) / 2 + 4;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="1.4"/>
  <text x="${x + w / 2}" y="${ty}" text-anchor="middle" font-size="13" font-weight="700" fill="${tc}">${esc(title)}</text>
  ${lines.map((l, i) => `<text x="${x + w / 2}" y="${ty + 16 + i * 14}" text-anchor="middle" font-size="11" font-weight="600" fill="${tc === '#fff' ? '#C8EEF0' : '#4D6F86'}">${esc(l)}</text>`).join('')}`;
};
const arrow = (x1, y1, x2, y2, label = '', color = NAVY, dash = false) => `
  <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.6" ${dash ? 'stroke-dasharray="5 4"' : ''} marker-end="url(#ah${color === TEAL ? 't' : color === ORANGE ? 'o' : 'n'})"/>
  ${label ? `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${color}">${esc(label)}</text>` : ''}`;
const defs = `<defs>${[['n', NAVY], ['t', TEAL], ['o', ORANGE]].map(([k, c]) => `<marker id="ah${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${c}"/></marker>`).join('')}</defs>`;

export const DIAGRAMS = {
  arch: `<svg viewBox="0 0 720 456" xmlns="http://www.w3.org/2000/svg" font-family="Quicksand, sans-serif" role="img" aria-label="Platform architecture">${defs}
    <text x="20" y="22" font-size="11" font-weight="700" letter-spacing="2" fill="#017A80">PEOPLE</text>
    ${box(20, 34, 150, 58, 'Residents', 'serial + phone')}
    ${box(20, 112, 150, 58, 'Estate team', 'password + SMS code')}
    ${box(20, 190, 150, 58, 'Gatemen', 'gate app')}
    ${box(20, 268, 150, 58, 'Public visitors', 'website, apply')}
    <rect x="215" y="26" width="230" height="376" rx="12" fill="${ICE}" stroke="${TEAL}" stroke-width="1.4"/>
    <text x="330" y="50" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="2" fill="#017A80">CLOUDFLARE</text>
    ${box(235, 64, 190, 70, 'Pages', 'website, portal, console\nsecurity headers, HTTPS')}
    ${box(235, 156, 190, 126, 'Worker API  /api', 'verifies identity & role\ntwo-step verification\nrate limits, audit log\nall money & resident writes', NAVY, NAVY, '#fff')}
    ${box(235, 318, 190, 62, 'R2 private storage', 'photos, documents, voice notes')}
    <rect x="490" y="26" width="210" height="232" rx="12" fill="#FFF6EE" stroke="${ORANGE}" stroke-width="1.4"/>
    <text x="595" y="50" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="2" fill="#B4560A">GOOGLE FIREBASE</text>
    ${box(508, 64, 174, 66, 'Authentication', 'accounts, role claims,\nverified-session claim')}
    ${box(508, 150, 174, 92, 'Cloud Firestore', 'estate records\nsecurity rules check\nrole + verification')}
    ${box(508, 318, 174, 62, 'SMS', 'Mobilesasa relay /\nAfrica\'s Talking')}
    ${arrow(170, 63, 233, 95)}
    ${arrow(170, 141, 233, 105)}
    ${arrow(170, 219, 233, 205)}
    ${arrow(170, 297, 233, 120)}
    ${arrow(330, 134, 330, 154, '', TEAL)}
    ${arrow(425, 200, 506, 200)}
    ${arrow(425, 172, 506, 105)}
    ${arrow(425, 262, 506, 342, '', ORANGE)}
    ${arrow(330, 282, 330, 316, '', TEAL)}
    ${arrow(425, 112, 506, 168, '', TEAL, true)}
    <g font-size="11" font-weight="700">
      <line x1="20" y1="428" x2="50" y2="428" stroke="${NAVY}" stroke-width="1.8"/><text x="58" y="432" fill="${INK}">HTTPS requests; server calls with its service account (writes, role claims)</text>
      <line x1="20" y1="444" x2="50" y2="444" stroke="${TEAL}" stroke-width="1.8" stroke-dasharray="5 4"/><text x="58" y="448" fill="${INK}">app reads, each checked by the security rules</text>
      <line x1="370" y1="444" x2="400" y2="444" stroke="${ORANGE}" stroke-width="1.8"/><text x="408" y="448" fill="${INK}">SMS: sign-in codes, serials, notices</text>
    </g>
  </svg>`,
  mfa: `<svg viewBox="0 0 720 430" xmlns="http://www.w3.org/2000/svg" font-family="Quicksand, sans-serif" role="img" aria-label="Two-step sign-in sequence">${defs}
    ${[['Team member\'s browser', 90], ['Firebase Authentication', 270], ['Worker API', 450], ['SMS provider → phone', 630]].map(([t, x]) => `<rect x="${x - 82}" y="14" width="164" height="38" rx="8" fill="${NAVY}"/><text x="${x}" y="38" text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">${esc(t)}</text><line x1="${x}" y1="52" x2="${x}" y2="416" stroke="#9FC3D6" stroke-width="1.2" stroke-dasharray="4 4"/>`).join('')}
    ${arrow(90, 82, 268, 82, '1  email + password')}
    ${arrow(270, 108, 92, 108, 'ID token: role, NOT yet verified', TEAL)}
    <rect x="12" y="122" width="156" height="34" rx="6" fill="#FBE9E9"/><text x="90" y="143" text-anchor="middle" font-size="10.5" font-weight="700" fill="#B42F2F">API + rules refuse console</text>
    ${arrow(90, 182, 448, 182, '2  send code (token attached)')}
    <rect x="370" y="196" width="160" height="50" rx="6" fill="${ICE}"/><text x="450" y="215" text-anchor="middle" font-size="10.5" font-weight="700" fill="${INK}">random 6 digits; store HMAC</text><text x="450" y="232" text-anchor="middle" font-size="10.5" font-weight="700" fill="${INK}">bound to account + session</text>
    ${arrow(452, 260, 628, 260, 'SMS: code (5 min)', ORANGE)}
    ${arrow(90, 296, 448, 296, '3  verify code')}
    <rect x="370" y="306" width="160" height="50" rx="6" fill="${ICE}"/><text x="450" y="325" text-anchor="middle" font-size="10.5" font-weight="700" fill="${INK}">expiry, 5 tries, single use,</text><text x="450" y="342" text-anchor="middle" font-size="10.5" font-weight="700" fill="${INK}">same session, rate limits</text>
    ${arrow(448, 372, 272, 372, '4  mark session verified (claim)', NAVY)}
    ${arrow(270, 398, 92, 398, '5  refreshed token: verified', TEAL)}
    <rect x="12" y="404" width="156" height="22" rx="6" fill="#E3F4EC"/><text x="90" y="419" text-anchor="middle" font-size="10.5" font-weight="700" fill="#157A55">console opens</text>
  </svg>`,
};
