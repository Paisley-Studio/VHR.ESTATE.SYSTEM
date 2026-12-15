// Installable app: registers the service worker and powers every "Get the app" button ([data-install]).
// Android / Chrome / Edge: the browser's own install prompt. iPhone / iPad (Safari has no prompt): short
// "Share → Add to Home Screen" instructions. Once installed (or opened as the app) the buttons hide.
import { toast } from '../components/toast.js';

let deferred = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function sync() {
  const root = document.documentElement;
  root.classList.toggle('app-installed', standalone());
  root.classList.toggle('can-install', !standalone() && (Boolean(deferred) || isIOS()));
}

export function initPwa() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
    addEventListener('load', () => navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch((e) => console.warn('service worker', e)));
  }
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; sync(); });
  addEventListener('appinstalled', () => { deferred = null; sync(); toast('VHR is installed. Find it on your home screen.'); });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-install]');
    if (!b) return;
    e.preventDefault();
    if (deferred) {
      deferred.prompt();
      const { outcome } = await deferred.userChoice.catch(() => ({}));
      if (outcome === 'accepted') deferred = null;
      sync();
    } else if (isIOS()) {
      toast('On iPhone: tap the Share button, then "Add to Home Screen".');
    } else {
      toast('Open your browser menu and choose "Install app" or "Add to Home screen".');
    }
  });
  sync();
}
