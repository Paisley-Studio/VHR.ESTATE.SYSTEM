// A leadership office's front page: who is signed in, what needs attention, and the office's pages.
import { html, mount, $ } from '../core/dom.js';
import { icon, stat } from '../components/ui.js';
import { session, positions } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { money, sum, today, fmtDate } from '../core/format.js';
import { OFFICES, titleIn, powersIn } from '../config/offices.js';

const greet = () => { const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: 'numeric', hourCycle: 'h23' }).format(new Date())); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default async function officeHome({ el, route }) {
  const id = route.office; const o = OFFICES[id];
  const pw = session.role === 'resident' ? powersIn(positions(), id) : o;
  const can = (a) => pw.pages.some((p) => p.area === a);
  const title = session.role === 'resident' ? titleIn(positions(), id) : 'Estate administration';
  const base = `/admin/${id}`;
  mount(el, html`
    <section class="office-hero" style="--office:${o.tone}">
      <div><span class="office-kicker">${icon(o.icon)}${o.name}</span>
        <h1>${greet()}, ${session.name.split(' ')[0]}.</h1>
        <p>${o.blurb}</p>
        <span class="office-role">${icon('crown')}${title}${pw.readOnly ? ' · view only' : ''}</span></div>
      <img src="/assets/brand/mark.png" alt="" width="120" height="120">
    </section>
    <div class="stats" data-stats></div>
    <h2 class="office-h">Your office</h2>
    <div class="office-tiles">${pw.pages.filter((p) => p.key).map((p) => html`<a class="office-tile" href="${base}/${p.key}">${icon(p.icon)}<b>${p.label}</b><span>${DESCRIBE[p.key] || ''}</span></a>`)}</div>`);

  const stats = $('[data-stats]', el);
  try {
    if (can('payments')) {
      const pend = await db.list('payments', { where: [['status', '==', 'pending']], limit: 1500 });
      const st = (s) => pend.filter((p) => p.recon?.state === s);
      const disc = [...st('amount'), ...st('duplicate')];
      const imports = await db.list('bank_imports', { orderBy: ['createdAt', 'desc'], limit: 1 }).catch(() => []);
      mount(stats, html`
        ${stat({ label: 'Waiting for review', value: pend.length, icon: 'hourglass', hint: money(sum(pend, (p) => p.amount)), href: `${base}/reconcile`, tone: pend.length ? 'warn' : '' })}
        ${stat({ label: 'Ready to approve', value: st('match').length, icon: 'circle-check', hint: `${money(sum(st('match'), (p) => p.amount))} on the statement`, href: `${base}/reconcile` })}
        ${stat({ label: 'Discrepancies', value: disc.length, icon: 'triangle-alert', hint: 'Amount differs or code reused', tone: disc.length ? 'bad' : '', href: `${base}/reconcile?tab=issues` })}
        ${stat({ label: 'Latest statement', value: imports[0] ? fmtDate(imports[0].to) : 'None', icon: 'file-spreadsheet', hint: imports[0] ? `${imports[0].added} lines · ${money(imports[0].credits)} in` : 'Upload one to reconcile', href: `${base}/${can('bank') ? 'bank' : 'reconcile'}` })}`);
    } else if (can('gatemen') || can('passes')) {
      const [gm, passes] = await Promise.all([can('gatemen') ? api.get('/admin/gatemen').catch(() => []) : [], can('passes') ? db.list('visitors', { where: [['date', '==', today()]], limit: 500 }).catch(() => []) : []]);
      const men = Array.isArray(gm) ? gm : [];
      mount(stats, html`
        ${can('gatemen') ? stat({ label: 'Gatemen', value: men.length, icon: 'shield', hint: `${men.filter((g) => g.active !== false).length} active`, href: `${base}/gatemen` }) : ''}
        ${can('passes') ? stat({ label: 'Passes for today', value: passes.length, icon: 'id-card', hint: `${passes.filter((v) => v.gateIn && !v.gateOut).length} inside now`, href: `${base}/passes` }) : ''}
        ${can('visits') ? stat({ label: 'Visit records', value: 'Open', icon: 'book-open', hint: 'Every check-in and out', href: `${base}/visits` }) : ''}`);
    } else {
      // Counts for the first few areas this office looks after.
      const COUNT = { notices: ['announcements', 'megaphone', 'Notices'], projects: ['projects', 'construction', 'Projects'], complaints: ['complaints', 'message-square', 'Complaints & requests'], documents: ['documents', 'folder-open', 'Documents'], honours: ['honours', 'award', 'Hall of Fame'], residents: ['residents', 'users-round', 'Residents'], maintenance: ['work_orders', 'wrench', 'Work orders'] };
      const show = pw.pages.map((p) => p.area).filter((a, i, arr) => a && COUNT[a] && arr.indexOf(a) === i).slice(0, 4);
      const ns = await Promise.all(show.map((a) => db.count(COUNT[a][0]).catch(() => 0)));
      mount(stats, html`${show.map((a, i) => stat({ label: COUNT[a][2], value: ns[i], icon: COUNT[a][1], hint: 'In the estate records', href: `${base}/${pw.pages.find((p) => p.area === a).key}` }))}`);
    }
  } catch (err) { mount(stats, ''); console.warn(err); }
}

const DESCRIBE = {
  reconcile: 'Check residents’ payments against the bank statement and approve.',
  payments: 'Every payment and receipt; record cash and bank payments.',
  bank: 'Upload statements; money in is matched to households.',
  arrears: 'Who owes what, month by month, with reminders.',
  expenses: 'Spending by category against the year’s budget.',
  billing: 'Monthly levies and special contributions.',
  gatemen: 'Add, suspend and manage the gatemen.',
  passes: 'Every visitor and gate pass in the estate.',
  visits: 'Who came in and out, and when.',
  operations: 'Guards, shifts, patrols, incidents and the vehicle log.',
  notices: 'Announcements to the estate or an avenue, with SMS.',
  documents: 'Minutes, meetings, policies and estate documents.',
  requests: 'Residents’ issues and requests to follow up.',
  complaints: 'Residents’ issues, disputes and requests, with every step recorded.',
  residents: 'Residents, phone numbers, serial numbers and activation messages.',
  projects: 'Estate projects, budgets and progress.',
  maintenance: 'Work orders and the infrastructure register.',
  contractors: 'Service providers, contracts and payments.',
  utilities: 'Water and power interruptions, with notices.',
  waste: 'Collection schedule and the pickup log.',
  cases: 'Disputes and complaints, with every step recorded.',
  hearings: 'Hearings, resolutions and signed records.',
  log: 'Every action taken in the system, by whom and when.',
  stars: 'Celebrate residents who make the estate better.',
};
