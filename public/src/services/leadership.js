// The estate's leadership positions, offices and permissions (config/offices.js), as the administrator
// set them up. Loaded once per visit from GET /api/leadership; the defaults stand in until it arrives
// (or if it cannot be loaded). After a change in Console → Estate leaders the page calls reload().
import { api } from './api.js';
import { applyLeadership } from '../config/offices.js';

let pending = null;
export function loadLeadership(force = false) {
  if (!pending || force) {
    pending = api.get('/leadership')
      .then((cfg) => { applyLeadership(cfg); window.dispatchEvent(new Event('vhr-leadership')); })
      .catch((e) => { console.warn('Leadership positions could not be loaded; using the defaults.', e?.message || e); pending = null; });
  }
  return pending;
}
/** Use a set the Worker just returned (after a save) without asking again. */
export function useLeadership(cfg) {
  applyLeadership(cfg);
  pending = Promise.resolve();
  window.dispatchEvent(new Event('vhr-leadership'));
}
