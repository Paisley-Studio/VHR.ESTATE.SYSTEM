// This browser's identity for residents' remembered devices (see worker/src/routes/devices.js): a random
// secret kept in localStorage (the server stores only a hash of it) and a readable name such as
// "Chrome on Android" for the resident's Security page.
const KEY = 'vhr.device';

function newSecret() {
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function deviceName(ua = navigator.userAgent) {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
    : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : /Windows/.test(ua) ? 'Windows computer'
      : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux computer' : 'Device';
  const browser = /EdgA?\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const app = matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  return `${app ? 'VHR app' : browser} on ${os}`;
}

/** { id, name } sent with resident sign-in and device calls. */
export function device() {
  let id = '';
  try { id = localStorage.getItem(KEY) || ''; if (!/^[a-f0-9]{32}$/.test(id)) { id = newSecret(); localStorage.setItem(KEY, id); } } catch { id = ''; }
  return { id, name: deviceName() };
}
