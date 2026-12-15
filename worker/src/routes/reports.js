// Open books: the avenue league, avenue reports (house-by-house status, arrears, avenue spending) and
// the estate report (every avenue, estate spending vs budget). Residents see their own avenue and the
// estate; avenue admins their avenue and the estate; the estate team everything. No names or phone
// numbers leave this route: houses are identified by house number only.
import { HttpError } from '../lib/http.js';
import { isMonth, localMonth, localDay, shiftMonth, groupBy } from '../lib/util.js';
import { isEstate, isResident } from '../lib/auth.js';
import { scopeOf } from '../lib/ledger.js';

const cache = new Map();
async function cached(key, fn, ttl = 60_000) {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, exp: Date.now() + ttl });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return value;
}
const sumOf = (l, f) => Math.round(l.reduce((s, x) => s + (Number(f(x)) || 0), 0) * 100) / 100;
const rate = (paid, billed) => (billed ? Math.round((paid / billed) * 100) : 0);
const months6 = (p) => Array.from({ length: 6 }, (_, i) => shiftMonth(p, i - 5));
const year = (p) => p.slice(0, 4);
const inYear = (d, y) => String(d || '').startsWith(y);
// Collection rates count the regular monthly levies; one-off contributions (ground-breaking fees, the
// Cabro fund) and arrears brought forward would distort a month's rate.
const levy = (b) => (b.type === 'estate' || b.type === 'avenue') && !b.carried;
// Money actually received in a month (what the committee's registers call "monthly collections"):
// levy payments dated that month, without register corrections and one-off contributions.
const ONE_OFF = /ground breaking|cabro/i;
const monthOf = (d) => (d instanceof Date ? localDay(d).slice(0, 7) : String(d || '').slice(0, 7));
// The month money arrived: the register month for imported entries, else the date received.
const paidMonth = (x) => x.receivedMonth || monthOf(x.receivedOn || x.proof?.read?.date || x.createdAt);
const receivedIn = (pays, p) => sumOf(pays.filter((x) => x.method !== 'adjustment' && !x.oneOff && paidMonth(x) === p),
  (x) => x.amount - sumOf((x.allocations || []).filter((a) => ONE_OFF.test(a.label || '')), (a) => a.amount));

async function avenueReport(db, id, period) {
  const [av, homes, bills, expenses, pays] = await Promise.all([
    db.get(`avenues/${id}`), db.query('households', [['avenue', '==', id]]), db.query('bills', [['avenue', '==', id]]),
    db.query('expenses', [['avenue', '==', id]]), db.query('payments', [['avenue', '==', id], ['status', '==', 'confirmed']]),
  ]);
  if (!av) throw new HttpError(404, 'Avenue not found.');
  const now = bills.filter((b) => b.period === period && levy(b));
  const byHome = groupBy(now, (b) => b.household);
  const open = groupBy(bills.filter((b) => b.status !== 'paid' && b.period <= period), (b) => b.household);
  const households = homes.filter((h) => h.status !== 'moved_out').map((h) => {
    const l = byHome[h.id] || []; const billed = sumOf(l, (b) => b.amount); const paid = sumOf(l, (b) => b.paid);
    return { id: h.id, house: h.house, billed, paid, arrears: sumOf(open[h.id] || [], (b) => b.amount - (b.paid || 0)), status: !l.length ? 'n/a' : paid >= billed ? 'paid' : paid > 0 ? 'partial' : 'unpaid' };
  }).sort((a, b) => String(a.house).localeCompare(String(b.house), undefined, { numeric: true }));
  const billed = sumOf(now, (b) => b.amount); const collected = sumOf(now, (b) => b.paid);
  const avExp = expenses.filter((e) => e.scope === 'avenue');
  return {
    avenue: id, name: av.name, period,
    totals: { billed, collected, rate: rate(collected, billed), received: receivedIn(pays.filter((x) => x.scope === 'avenue'), period), paid: households.filter((h) => h.status === 'paid').length, unpaid: households.filter((h) => ['unpaid', 'partial'].includes(h.status)).length },
    households,
    months: months6(period).map((p) => { const l = bills.filter((b) => b.period === p && levy(b)); return { period: p, billed: sumOf(l, (b) => b.amount), collected: sumOf(l, (b) => b.paid) }; }),
    expenses: Object.entries(groupBy(avExp.filter((e) => inYear(e.date, year(period))), (e) => e.category || 'other')).map(([category, l]) => ({ category, amount: sumOf(l, (e) => e.amount) })).sort((a, b) => b.amount - a.amount),
    balance: Math.round((sumOf(pays.filter((p) => p.scope === 'avenue' && p.method !== 'adjustment'), (p) => p.amount) - sumOf(avExp, (e) => e.amount)) * 100) / 100,
  };
}

async function estateReport(db, period) {
  const [avenues, homes, bills, expenses, budgets, pays, other] = await Promise.all([
    db.query('avenues', []), db.query('households', []), db.query('bills', [['period', '>=', shiftMonth(period, -5)], ['period', '<=', period]]),
    db.query('expenses', [['scope', '==', 'estate']]), db.query('budgets', [['year', '==', year(period)]]), db.query('payments', [['scope', '==', 'estate'], ['status', '==', 'confirmed']]),
    db.query('other_income', []),
  ]);
  const now = bills.filter((b) => b.period === period && levy(b));
  const nowByAv = groupBy(now, (b) => b.avenue); const homesByAv = groupBy(homes.filter((h) => h.status !== 'moved_out'), (h) => h.avenue);
  const rows = avenues.filter((a) => a.active !== false).map((a) => { const l = nowByAv[a.id] || []; const billed = sumOf(l, (b) => b.amount); const collected = sumOf(l, (b) => b.paid); return { id: a.id, name: a.name, households: (homesByAv[a.id] || []).length, billed, collected, rate: rate(collected, billed) }; })
    .sort((a, b) => b.rate - a.rate || b.collected - a.collected);
  const billed = sumOf(now, (b) => b.amount); const collected = sumOf(now, (b) => b.paid);
  const estateBills = now.filter((b) => scopeOf(b.type) === 'estate');
  const y = expenses.filter((e) => inYear(e.date, year(period)));
  return {
    period, avenues: rows,
    totals: { billed, collected, rate: rate(collected, billed), received: receivedIn(pays, period) + sumOf(other.filter((o) => o.period === period && !ONE_OFF.test(o.label)), (o) => o.amount), unpaid: Object.values(groupBy(now, (b) => b.household)).filter((l) => sumOf(l, (b) => b.paid) < sumOf(l, (b) => b.amount)).length, estateBilled: sumOf(estateBills, (b) => b.amount), estateCollected: sumOf(estateBills, (b) => b.paid) },
    months: months6(period).map((p) => { const l = bills.filter((b) => b.period === p && levy(b)); return { period: p, billed: sumOf(l, (b) => b.amount), collected: sumOf(l, (b) => b.paid) }; }),
    expenses: Object.entries(groupBy(y, (e) => e.category || 'other')).map(([category, l]) => ({ category, amount: sumOf(l, (e) => e.amount) })).sort((a, b) => b.amount - a.amount),
    spentYear: sumOf(y, (e) => e.amount),
    budgetYear: sumOf(budgets.filter((b) => !b.avenue), (b) => b.amount),
    // Money in: levies and contributions received (register corrections are not money) + other estate
    // income (plot trading fees, payments whose payer is unknown); money out: estate spending.
    otherIncome: sumOf(other, (o) => o.amount),
    balance: Math.round((sumOf(pays.filter((p) => p.method !== 'adjustment'), (p) => p.amount) + sumOf(other, (o) => o.amount) - sumOf(expenses, (e) => e.amount)) * 100) / 100,
  };
}

/** The latest month (up to now) in which the estate levy was billed; reports open on it by default. */
async function latestBilled(db) {
  const now = localMonth();
  return cached(`latest:${now}`, async () => {
    for (let i = 0; i < 12; i++) {
      const p = shiftMonth(now, -i);
      if ((await db.query('bills', [['period', '==', p], ['type', '==', 'estate']], { limit: 1 })).length) return p;
    }
    return now;
  });
}
const periodFrom = async (db, url) => (isMonth(url.searchParams.get('period')) ? url.searchParams.get('period') : latestBilled(db));

// ── Registers (like the committee's sheets): No · Name · Opening balance · Paid this year · Expected
// to date · Balance (negative = deficit). Balances follow the ledger: opening + money received this year
// − levies billed this year up to the month. The opening balance is last year's closing balance: the
// balance brought into the first year (brought-forward bills, opening credit) plus everything received
// before this year, minus everything billed before it. So each new year starts from where the last ended.
const yearOf = (url, fallback) => (/^\d{4}$/.test(url.searchParams.get('year') || '') ? url.searchParams.get('year') : fallback.slice(0, 4));
const scopeParam = (url) => (url.searchParams.get('scope') === 'avenue' ? 'avenue' : 'estate');
const nameOf = (h) => h.headName || h.sheetName || '-';
const byNo = (a, b) => String(a.no).localeCompare(String(b.no), undefined, { numeric: true });

async function avenueData(db, id) {
  return cached(`avd:${id}`, async () => {
    const [av, homes, bills, pays] = await Promise.all([
      db.get(`avenues/${id}`), db.query('households', [['avenue', '==', id]]), db.query('bills', [['avenue', '==', id]]),
      db.query('payments', [['avenue', '==', id], ['status', '==', 'confirmed']]),
    ]);
    if (!av) throw new HttpError(404, 'Avenue not found.');
    return { av, homes: homes.filter((h) => h.status !== 'moved_out'), bills, pays };
  }, 60_000);
}

/** Each household's opening, paid, expected and balance in one scope, up to the end of `period`. */
function registerRows({ homes, bills, pays }, scope, period) {
  const y = period.slice(0, 4); const start = `${y}-01`;
  const inScope = (b) => scopeOf(b.type) === scope;
  const B = groupBy(bills.filter(inScope), (b) => b.household);
  const P = groupBy(pays.filter((p) => (p.scope || 'estate') === scope), (p) => p.household);
  return homes.map((h) => {
    const bl = B[h.id] || []; const pl = P[h.id] || [];
    const carried = bl.filter((b) => b.carried || b.period < start);
    const paidBefore = sumOf(pl.filter((p) => paidMonth(p) < start), (p) => p.amount);
    const opening = Math.round(((Number(h.openingCredit?.[scope]) || 0) - sumOf(carried, (b) => b.amount) + paidBefore) * 100) / 100;
    const expected = sumOf(bl.filter((b) => !b.carried && b.period >= start && b.period <= period), (b) => b.amount);
    const paid = sumOf(pl.filter((p) => { const m = paidMonth(p); return m >= start && m <= period; }), (p) => p.amount);
    return { id: h.id, no: h.house, name: nameOf(h), opening, paid, expected, balance: Math.round((opening + paid - expected) * 100) / 100, billed: bl.length > 0 };
  }).filter((r) => r.billed || r.opening).sort(byNo);
}

function monthCards(data, scope, y, last) {
  const months = Array.from({ length: Number(last.slice(5, 7)) }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const inScope = (b) => scopeOf(b.type) === scope;
  const pays = data.pays.filter((p) => (p.scope || 'estate') === scope);
  return months.map((p) => {
    const l = data.bills.filter((b) => b.period === p && levy(b) && inScope(b));
    const billed = sumOf(l, (b) => b.amount); const collected = sumOf(l, (b) => b.paid);
    const per = groupBy(l, (b) => b.household);
    const rows = registerRows(data, scope, p);
    return { period: p, billed, collected, rate: rate(collected, billed), received: receivedIn(pays, p), households: Object.keys(per).length,
      paidUp: Object.values(per).filter((x) => sumOf(x, (b) => b.paid) >= sumOf(x, (b) => b.amount)).length, balance: sumOf(rows, (r) => r.balance) };
  });
}

export default function register(add) {
  add('GET', '/reports/avenue/:id/months', async ({ db, params, url, user }) => {
    const latest = await latestBilled(db); const y = yearOf(url, latest);
    const last = y < latest.slice(0, 4) ? `${y}-12` : latest;
    const data = await avenueData(db, params.id);
    // Residents see nothing of an avenue levy that is switched off (levy 0); the team still can.
    const hidden = isResident(user) && !(Number(data.av.levy) > 0);
    const scope = hidden ? 'estate' : scopeParam(url);
    const hasAvenueLevy = !hidden && (Number(data.av.levy) > 0 || data.bills.some((b) => scopeOf(b.type) === 'avenue'));
    return cached(`avm:${params.id}:${y}:${scope}:${last}:${hidden ? 'r' : ''}`, () => ({ avenue: params.id, name: data.av.name, year: y, scope, scopes: hasAvenueLevy ? ['estate', 'avenue'] : ['estate'], months: monthCards(data, scope, y, last) }), 60_000);
  }, { authed: true });

  add('GET', '/reports/avenue/:id/register', async ({ db, params, url, user }) => {
    const period = await periodFrom(db, url);
    const data = await avenueData(db, params.id);
    const scope = isResident(user) && !(Number(data.av.levy) > 0) ? 'estate' : scopeParam(url);
    const rows = registerRows(data, scope, period);
    return { avenue: params.id, name: data.av.name, period, scope, rows,
      totals: { opening: sumOf(rows, (r) => r.opening), paid: sumOf(rows, (r) => r.paid), expected: sumOf(rows, (r) => r.expected), balance: sumOf(rows, (r) => r.balance), deficit: rows.filter((r) => r.balance < 0).length } };
  }, { authed: true });

  // The whole estate as avenue cards (estate levy), up to the latest billed month.
  add('GET', '/reports/estate/avenues', async ({ db, url }) => {
    const latest = await latestBilled(db); const y = yearOf(url, latest);
    const period = y < latest.slice(0, 4) ? `${y}-12` : latest;
    return cached(`esa:${period}`, async () => {
      const avenues = (await db.query('avenues', [])).filter((a) => a.active !== false);
      const cards = await Promise.all(avenues.map(async (a) => {
        const data = await avenueData(db, a.id);
        const rows = registerRows(data, 'estate', period);
        const now = data.bills.filter((b) => b.period === period && levy(b) && scopeOf(b.type) === 'estate');
        return { id: a.id, name: a.name, number: a.number || 0, households: rows.length, opening: sumOf(rows, (r) => r.opening), paid: sumOf(rows, (r) => r.paid), expected: sumOf(rows, (r) => r.expected), balance: sumOf(rows, (r) => r.balance), deficit: rows.filter((r) => r.balance < 0).length, rate: rate(sumOf(now, (b) => b.paid), sumOf(now, (b) => b.amount)) };
      }));
      cards.sort((a, b) => (a.number || 99) - (b.number || 99) || a.name.localeCompare(b.name, undefined, { numeric: true }));
      const t = (k) => sumOf(cards, (c) => c[k]);
      return { year: y, period, avenues: cards, totals: { households: t('households'), opening: t('opening'), paid: t('paid'), expected: t('expected'), balance: t('balance') } };
    }, 120_000);
  }, { authed: true });

  add('GET', '/reports/league', async ({ db }) => {
    const period = await latestBilled(db);
    return cached(`league:${period}`, async () => {
      const [avenues, bills] = await Promise.all([db.query('avenues', []), db.query('bills', [['period', '==', period]])]);
      const by = groupBy(bills.filter(levy), (b) => b.avenue);
      return { period, avenues: avenues.filter((a) => a.active !== false && by[a.id]).map((a) => ({ id: a.id, name: a.name, rate: rate(sumOf(by[a.id], (b) => b.paid), sumOf(by[a.id], (b) => b.amount)) })).sort((a, b) => b.rate - a.rate) };
    });
  }, { authed: true });

  add('GET', '/reports/avenue/:id', async ({ db, params, url, user }) => {
    if (!isEstate(user) && user.avenue !== params.id) throw new HttpError(403, 'You can open your own avenue\'s report and the estate report.');
    const period = await periodFrom(db, url);
    return cached(`av:${params.id}:${period}`, () => avenueReport(db, params.id, period), 30_000);
  }, { authed: true });

  add('GET', '/reports/estate', async ({ db, url }) => {
    const period = await periodFrom(db, url);
    return cached(`estate:${period}`, () => estateReport(db, period), 30_000);
  }, { authed: true });
}
