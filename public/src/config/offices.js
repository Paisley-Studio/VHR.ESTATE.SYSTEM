// Estate leaders: residents the administrator appoints to a position (Console → Estate leaders). Each
// position belongs to an office portal at /admin/<office> and carries its own permissions: ticked boxes
// of "view / edit / delete" per area (payments, residents, gatemen …). A leader sees only the pages their
// positions allow, and the Worker refuses every other route and collection.
//
// The administrator creates, edits and deletes positions and their permissions; the list is stored in
// Firestore (settings/leadership, written only by the Worker) and served at GET /api/leadership. Until it
// is first saved, the defaults below apply. Shared by the browser (navigation) and the Worker (checks).

// ── What a position can be allowed to do ────────────────────────────────────────────────────────────
// Each area: the office pages it opens, and per level the collections it may read / write / delete and
// the API routes it may call with estate-team powers. "edit" and "delete" always include "view".
const FILES = 'POST /files/:kind';
export const AREAS = [
  { id: 'payments', group: 'Money', label: 'Payments & reconciliation', hint: 'Residents’ payments, review against the bank statement, receipts',
    pages: [{ key: 'reconcile', label: 'Review & reconcile', icon: 'scan-line', module: 'office/reconcile', badge: 'review' }, { key: 'payments', label: 'Payments & receipts', icon: 'hand-coins', module: 'admin/payments' }, { key: 'guide', label: 'Finance documentation', icon: 'book-open', module: 'office/finance-guide' }],
    view: { read: ['payments', 'bank_txns', 'bank_imports', 'households', 'residents', 'bills'], routes: ['GET /admin/recon/history', 'GET /admin/recon/history/:id'] },
    edit: { routes: ['POST /admin/payments/:id/confirm', 'POST /admin/payments/:id/reject', 'POST /admin/payments', 'POST /admin/recon/approve', 'POST /admin/recon/rescan', 'POST /admin/payments/:id/correct', 'POST /admin/payments/:id/return', 'POST /admin/recon/run', 'POST /admin/payments/:id/edit', FILES] },
    delete: { routes: ['POST /admin/payments/:id/void', 'POST /admin/bank/imports/delete'] } },
  { id: 'bank', group: 'Money', label: 'Bank statements', hint: 'Upload statements and match money in to households',
    pages: [{ key: 'bank', label: 'Bank statements', icon: 'file-spreadsheet', module: 'admin/bank' }],
    view: { read: ['bank_txns', 'bank_imports', 'households', 'residents', 'payments'], routes: ['GET /admin/recon/history', 'GET /admin/recon/history/:id'] },
    edit: { routes: ['POST /admin/bank/import', 'POST /admin/bank/txns/:id/allocate', 'POST /admin/bank/allocate', 'POST /admin/bank/txns/:id/assign', 'POST /admin/bank/txns/:id/exclude', 'POST /admin/bank/txns/:id/reopen', 'POST /admin/recon/rescan', 'POST /admin/recon/run', FILES] },
    delete: { routes: ['POST /admin/bank/imports/delete'] } },
  { id: 'balances', group: 'Money', label: 'Balances & arrears', hint: 'Who owes what, month by month; edit a household’s bills, payments and credit',
    pages: [{ key: 'arrears', label: 'Balances & arrears', icon: 'chart-pie', module: 'admin/arrears' }, { key: 'opening', label: 'Opening balances', icon: 'lock', module: 'admin/opening' }],
    view: { read: ['bills', 'households', 'payments', 'residents'], routes: ['GET /admin/opening-balances'] },
    edit: { routes: ['PATCH /admin/bills/:id', 'POST /admin/bills', 'POST /admin/payments/:id/edit', 'POST /admin/households/:id/credit', 'POST /admin/opening-balances', 'POST /admin/opening-balances/lock'] },
    delete: { routes: ['DELETE /admin/bills/:id', 'POST /admin/payments/:id/void'] } },
  { id: 'expenses', group: 'Money', label: 'Expenses & budgets', hint: 'Spending by category against the budget',
    pages: [{ key: 'expenses', label: 'Expenses & budgets', icon: 'banknote', module: 'admin/finance' }],
    view: { read: ['expenses', 'budgets'] }, edit: { write: ['expenses', 'budgets'], routes: [FILES] }, delete: { del: ['expenses', 'budgets'] } },
  { id: 'billing', group: 'Money', label: 'Billing & levies', hint: 'Monthly levies, special contributions, reminders',
    pages: [{ key: 'billing', label: 'Billing & levies', icon: 'receipt', module: 'admin/billing' }],
    view: { read: ['bills', 'households', 'residents'] }, edit: { routes: ['POST /admin/billing/run', 'POST /admin/billing/special', 'POST /admin/billing/remind', 'POST /admin/bills/bulk', 'POST /admin/avenues/:id/levy'] } },

  { id: 'residents', group: 'People', label: 'Residents register', hint: 'Residents, phone numbers, serial numbers and activation messages',
    pages: [{ key: 'residents', label: 'Residents', icon: 'users-round', module: 'admin/residents' }],
    view: { read: ['residents', 'households'] },
    edit: { routes: ['POST /admin/residents', 'PATCH /admin/residents/:id', 'POST /admin/residents/:id/serial', 'POST /admin/residents/:id/sms', 'POST /admin/residents/activation'] } },
  { id: 'complaints', group: 'People', label: 'Complaints & requests', hint: 'Residents’ issues, disputes and requests',
    pages: [{ key: 'complaints', label: 'Complaints & requests', icon: 'message-square', module: 'admin/complaints' }],
    view: { read: ['complaints'] }, edit: { routes: ['PATCH /admin/complaints/:id'] } },
  { id: 'notices', group: 'People', label: 'Announcements', hint: 'Notices to the estate or an avenue, with SMS',
    pages: [{ key: 'notices', label: 'Announcements', icon: 'megaphone', module: 'admin/announcements' }],
    view: { read: ['announcements'] }, edit: { write: ['announcements'], routes: ['POST /announcements', FILES] }, delete: { del: ['announcements'] } },
  { id: 'honours', group: 'People', label: 'Hall of Fame', hint: 'Celebrate residents who make the estate better',
    pages: [{ key: 'stars', label: 'Hall of Fame', icon: 'award', module: 'admin/stars' }],
    view: { read: ['honours'] }, edit: { write: ['honours'], routes: [FILES] }, delete: { del: ['honours'] } },

  { id: 'gatemen', group: 'Security', label: 'Gatemen', hint: 'Add, suspend and manage the gatemen',
    pages: [{ key: 'gatemen', label: 'Gatemen', icon: 'shield', module: 'admin/gatemen' }],
    view: { routes: ['GET /admin/gatemen'] }, edit: { routes: ['POST /admin/gatemen', 'PATCH /admin/gatemen/:uid'] }, delete: { routes: ['DELETE /admin/gatemen/:uid'] } },
  { id: 'passes', group: 'Security', label: 'Gate passes', hint: 'Every visitor and gate pass in the estate',
    pages: [{ key: 'passes', label: 'Gate passes', icon: 'id-card', module: 'admin/visitors' }],
    view: { read: ['visitors'], routes: ['GET /gate/visitors/qr/:token'] }, edit: { write: ['visitors'] }, delete: { del: ['visitors'] } },
  { id: 'visits', group: 'Security', label: 'Visit records', hint: 'Who came in and out, and when',
    pages: [{ key: 'visits', label: 'Visit records', icon: 'book-open', module: 'admin/visit-records' }],
    view: { read: ['visitors'], routes: ['GET /admin/visitors/records'] } },
  { id: 'security', group: 'Security', label: 'Guards, patrols & incidents', hint: 'Guards, shifts, patrols, incidents and the vehicle log',
    pages: [{ key: 'operations', label: 'Guards & incidents', icon: 'siren', module: 'admin/security' }],
    view: { read: ['incidents', 'guards', 'shifts', 'patrols', 'vehicle_log', 'contractors'] },
    edit: { write: ['incidents', 'guards', 'shifts', 'patrols', 'vehicle_log'], routes: ['POST /announcements', FILES] },
    delete: { del: ['incidents', 'guards', 'shifts', 'patrols', 'vehicle_log'] } },

  { id: 'documents', group: 'Office', label: 'Documents & meetings', hint: 'Minutes, meetings, hearings, policies and records',
    pages: [{ key: 'documents', label: 'Documents & meetings', icon: 'folder-open', module: 'admin/documents' }],
    view: { read: ['documents', 'meetings'] }, edit: { write: ['documents', 'meetings'], routes: [FILES] }, delete: { del: ['documents', 'meetings'] } },
  { id: 'projects', group: 'Development', label: 'Estate projects', hint: 'Projects, budgets and progress',
    pages: [{ key: 'projects', label: 'Estate projects', icon: 'construction', module: 'admin/projects' }],
    view: { read: ['projects', 'contractors'] }, edit: { write: ['projects'], routes: [FILES] }, delete: { del: ['projects'] } },
  { id: 'maintenance', group: 'Development', label: 'Maintenance', hint: 'Work orders and the infrastructure register',
    pages: [{ key: 'maintenance', label: 'Maintenance', icon: 'wrench', module: 'admin/maintenance' }],
    view: { read: ['work_orders', 'assets', 'contractors'] }, edit: { write: ['work_orders', 'assets'], routes: [FILES] }, delete: { del: ['work_orders', 'assets'] } },
  { id: 'contractors', group: 'Development', label: 'Contractors', hint: 'Service providers, contracts and payments',
    pages: [{ key: 'contractors', label: 'Contractors', icon: 'hard-hat', module: 'admin/contractors' }],
    view: { read: ['contractors', 'contractor_payments', 'service_reviews'] }, edit: { write: ['contractors', 'contractor_payments', 'service_reviews'], routes: [FILES] }, delete: { del: ['contractors', 'contractor_payments', 'service_reviews'] } },
  { id: 'utilities', group: 'Development', label: 'Utilities', hint: 'Water and power interruptions, with notices',
    pages: [{ key: 'utilities', label: 'Utilities', icon: 'droplet', module: 'admin/utilities' }],
    view: { read: ['utility_interruptions'] }, edit: { write: ['utility_interruptions'], routes: ['POST /announcements'] }, delete: { del: ['utility_interruptions'] } },
  { id: 'waste', group: 'Development', label: 'Garbage & waste', hint: 'Collection schedule and the pickup log',
    pages: [{ key: 'waste', label: 'Garbage & waste', icon: 'trash-2', module: 'admin/waste' }],
    view: { read: ['waste_collections', 'waste_schedules'] }, edit: { write: ['waste_collections', 'waste_schedules'] }, delete: { del: ['waste_collections', 'waste_schedules'] } },

  { id: 'activity', group: 'Oversight', label: 'Activity log', hint: 'Every action taken in the system, by whom and when',
    pages: [{ key: 'log', label: 'Activity log', icon: 'history', module: 'admin/activity' }],
    view: { read: ['audit_logs'] } },
];
export const AREA = Object.fromEntries(AREAS.map((a) => [a.id, a]));
export const LEVELS = [['view', 'View'], ['edit', 'Add & edit'], ['delete', 'Delete']];
export const levelsOf = (area) => LEVELS.map(([l]) => l).filter((l) => l === 'view' || area[l]);
const ALWAYS_READ = ['avenues'];

/** Clean a permission list: known area:level pairs only, and edit/delete always bring view. */
export function cleanPerms(list = []) {
  const out = new Set();
  for (const p of Array.isArray(list) ? list : []) {
    const [a, l] = String(p).split(':');
    if (!AREA[a] || !levelsOf(AREA[a]).includes(l)) continue;
    out.add(`${a}:${l}`); out.add(`${a}:view`);
  }
  return AREAS.flatMap((a) => levelsOf(a).map((l) => `${a.id}:${l}`)).filter((p) => out.has(p));
}

// ── The defaults (the estate's positions until the administrator changes them) ──────────────────────
const all = (...ids) => ids.flatMap((id) => levelsOf(AREA[id]).map((l) => `${id}:${l}`));
const viewOf = (...ids) => ids.map((id) => `${id}:view`);
export const DEFAULT_LEADERSHIP = {
  offices: {
    finance: { name: 'Finance & Treasury', short: 'Treasury', icon: 'landmark', tone: '#0E8A5F', blurb: 'Review payments, reconcile the bank statement, keep the estate books and send remittance reports.' },
    security: { name: 'Security', short: 'Security', icon: 'shield-check', tone: '#01406D', blurb: 'Manage the gatemen, visitor passes, visit records, guards, patrols and incidents.' },
    secretary: { name: 'Secretariat', short: 'Secretary', icon: 'notebook-pen', tone: '#6B4FBB', blurb: 'Notices to residents, meetings and minutes, estate documents and residents’ requests.' },
    development: { name: 'Development', short: 'Development', icon: 'construction', tone: '#C26A00', blurb: 'Estate projects, roads and lights, maintenance work orders, contractors and utilities.' },
    conflict: { name: 'Conflict Resolution', short: 'Conflicts', icon: 'scale', tone: '#B23A48', blurb: 'Disputes and complaints between neighbours, hearings and the record of every resolution.' },
    audit: { name: 'Compliance & Audit', short: 'Audit', icon: 'file-search', tone: '#3A5A78', blurb: 'Read-only view of the books: payments, the bank, balances, expenses and every action taken.' },
    welfare: { name: 'VHR Welfare', short: 'Welfare', icon: 'heart-handshake', tone: '#D14D72', blurb: 'Look after neighbours: welfare notices, residents’ requests and the Hall of Fame.' },
  },
  positions: {
    treasurer: { label: 'Treasurer', office: 'finance', perms: [...all('payments', 'bank', 'balances', 'expenses', 'billing'), 'residents:view'] },
    assistant_treasurer: { label: 'Assistant Treasurer', office: 'finance', perms: [...all('payments', 'bank', 'balances', 'expenses', 'billing'), 'residents:view'] },
    chair_security: { label: 'Chairperson – Security', office: 'security', perms: all('gatemen', 'passes', 'visits', 'security') },
    secretary: { label: 'Secretary', office: 'secretary', perms: all('notices', 'documents', 'complaints') },
    chair_development: { label: 'Chairperson – Development', office: 'development', perms: all('projects', 'maintenance', 'contractors', 'utilities', 'waste') },
    chair_conflict: { label: 'Chairperson – Conflict Resolution', office: 'conflict', perms: all('complaints', 'documents') },
    compliance_audit: { label: 'Compliance & Audit team', office: 'audit', perms: viewOf('payments', 'bank', 'balances', 'expenses', 'activity') },
    welfare: { label: 'VHR Welfare', office: 'welfare', perms: all('notices', 'complaints', 'honours') },
  },
};

// Console addresses an office may not take (its address is /admin/<office>).
export const RESERVED = ['signin', 'website', 'reports', 'avenues', 'households', 'residents', 'applications', 'billing', 'payments', 'receipts', 'bank', 'arrears', 'opening-balances', 'expenses',
  'security-ops', 'leaders', 'waste', 'maintenance', 'utilities', 'projects', 'contractors', 'visitors', 'visit-records', 'gatemen', 'complaints', 'announcements',
  'outbox', 'stars', 'documents', 'chat', 'team', 'dataset', 'settings', 'site-security', 'activity', 'account', 'leadership', 'office', 'portal', 'gate'];
export const OFFICE_ICONS = ['landmark', 'shield-check', 'notebook-pen', 'construction', 'scale', 'file-search', 'heart-handshake', 'crown', 'users-round', 'megaphone', 'wrench', 'hand-coins', 'shield', 'award', 'folder-open', 'message-square', 'trash-2', 'droplet', 'briefcase', 'star'];
export const OFFICE_TONES = ['#0E8A5F', '#01406D', '#6B4FBB', '#C26A00', '#B23A48', '#3A5A78', '#D14D72', '#1F7A8C', '#7A5C00', '#2E2E38'];

// ── The live set (replaced in place by applyLeadership, so importers always see the current one) ─────
export const POSITIONS = {};
export const POSITION_LIST = [];
export const OFFICES = {};
export const OFFICE_IDS = [];

/** Pages, data and routes that a permission list opens (always starts with the office overview). */
export function powersOf(perms = []) {
  const p = new Set(cleanPerms(perms));
  const can = (area, level = 'view') => p.has(`${area}:${level}`);
  const read = new Set(ALWAYS_READ); const write = new Set(); const del = new Set(); const routes = new Set();
  const pages = [{ key: '', label: 'Overview', icon: 'layout-dashboard', module: 'office/home' }];
  for (const a of AREAS) {
    if (!can(a.id)) continue;
    pages.push(...a.pages.map((x) => ({ ...x, area: a.id })));
    for (const l of levelsOf(a)) {
      if (!can(a.id, l)) continue;
      const g = a[l] || {};
      (g.read || []).forEach((x) => read.add(x)); (g.write || []).forEach((x) => { write.add(x); read.add(x); });
      (g.del || []).forEach((x) => { del.add(x); read.add(x); }); (g.routes || []).forEach((x) => routes.add(x));
    }
  }
  const editsAnything = [...p].some((x) => !x.endsWith(':view'));
  return { perms: [...p], can, read: [...read], write: [...write], del: [...del], routes: [...routes], pages, readOnly: !editsAnything };
}

/** Load a leadership set (from settings/leadership or the defaults). Invalid entries are dropped. */
export function applyLeadership(cfg) {
  const src = cfg && cfg.positions && cfg.offices ? cfg : DEFAULT_LEADERSHIP;
  for (const k of Object.keys(POSITIONS)) delete POSITIONS[k];
  for (const k of Object.keys(OFFICES)) delete OFFICES[k];
  for (const [id, p] of Object.entries(src.positions)) if (src.offices[p?.office]) POSITIONS[id] = { label: String(p.label || id), office: p.office, perms: cleanPerms(p.perms) };
  for (const [id, o] of Object.entries(src.offices)) {
    const perms = Object.values(POSITIONS).filter((p) => p.office === id).flatMap((p) => p.perms);
    if (!Object.values(POSITIONS).some((p) => p.office === id)) continue;
    OFFICES[id] = { name: String(o.name || id), short: String(o.short || o.name || id), icon: o.icon || 'crown', tone: o.tone || '#01406D', blurb: String(o.blurb || ''), ...powersOf(perms) };
  }
  POSITION_LIST.length = 0; POSITION_LIST.push(...Object.entries(POSITIONS).map(([id, p]) => ({ id, ...p })));
  OFFICE_IDS.length = 0; OFFICE_IDS.push(...Object.keys(OFFICES));
  return { offices: OFFICES, positions: POSITIONS };
}
applyLeadership(DEFAULT_LEADERSHIP);

/** The stored form of the live set (what POST /admin/leadership takes). */
export const leadershipDoc = () => ({
  offices: Object.fromEntries(OFFICE_IDS.map((id) => { const o = OFFICES[id]; return [id, { name: o.name, short: o.short, icon: o.icon, tone: o.tone, blurb: o.blurb }]; })),
  positions: Object.fromEntries(POSITION_LIST.map((p) => [p.id, { label: p.label, office: p.office, perms: p.perms }])),
});

export const positionLabel = (id) => POSITIONS[id]?.label || id;
/** The offices a person's positions open (in office order). */
export const officesOf = (positions = []) => OFFICE_IDS.filter((o) => (positions || []).some((p) => POSITIONS[p]?.office === o));
export const holdsOffice = (positions, office) => officesOf(positions).includes(office);
/** The permissions a person has in one office: everything their positions there allow, together. */
export const permsIn = (positions = [], office) => cleanPerms((positions || []).filter((p) => POSITIONS[p]?.office === office).flatMap((p) => POSITIONS[p].perms));
export const powersIn = (positions, office) => powersOf(permsIn(positions, office));
/** Anyone holding a position whose permissions include area:level (e.g. who reviews payments). */
export const holdsPermission = (positions = [], perm) => (positions || []).some((p) => POSITIONS[p]?.perms.includes(perm));
/** The person's title in an office, e.g. "Treasurer" or "Assistant Treasurer". */
export const titleIn = (positions = [], office) => (positions || []).filter((p) => POSITIONS[p]?.office === office).map(positionLabel).join(' · ') || OFFICES[office]?.name || '';

/** A fixed copy of the defaults, for the demo sandbox (never changes with the estate's own setup). */
export const DEMO = (() => {
  const offices = {}; const positions = {};
  for (const [id, o] of Object.entries(DEFAULT_LEADERSHIP.offices)) offices[id] = { ...o };
  for (const [id, p] of Object.entries(DEFAULT_LEADERSHIP.positions)) positions[id] = { ...p };
  return { OFFICES: offices, POSITIONS: positions, POSITION_LIST: Object.entries(positions).map(([id, p]) => ({ id, ...p })), positionLabel: (id) => positions[id]?.label || id };
})();
