// Built-in estate content and reference lists. /setup writes ESTATE and AVENUES into Firestore; after
// that everything here is edited from Admin → Settings / Avenues. The public site falls back to these
// values until Firestore is connected.
/** 1 → "1st", 2 → "2nd", 11 → "11th". Avenues are known by number: "8th Avenue". */
export const ordinal = (k) => `${k}${[11, 12, 13].includes(k % 100) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[k % 10] || 'th'}`;

// Payment details every resident sees (estate) and 8th Avenue residents see (their avenue levy).
// Admins edit these later in Console → Estate settings and Console → Avenues / Payments.
export const ESTATE_PAY_INFO = 'Monthly Estate kitty (Security & Road Maintenance): Ksh 1,000.\nVigilance Homes Residents Association bank details: Paybill No. 972900, Account No. 03447780009.';
export const AVENUE8_PAY_INFO = '8th Avenue security levy: Ksh 500 per month.\nPay by M-Pesa (Send Money) to 0722802532.';

export const ESTATE = {
  name: 'Vigilance Homes Residency',
  short: 'VHR',
  tagline: 'Serene & Secure',
  motto: 'Building a better tomorrow',
  location: 'Nairobi, Kenya',
  email: 'info@vigilancehomes.co.ke',
  phone: '+254 700 000 000',
  security: '+254 711 000 000',
  // levies.avenue is no longer used for billing: each avenue sets its own levy (avenues/{id}.levy).
  levies: { estate: 1000, avenue: 0, dueDay: 10 },
  paybill: { number: '972900', accountHint: 'Account No. 03447780009' },
  bank: { name: 'Paybill 972900', accountName: 'Vigilance Homes Residents Association', account: '03447780009', branch: '' },
  payInfo: ESTATE_PAY_INFO,
  hero: {
    eyebrow: 'Ten avenues · One family',
    title: 'A home your family',
    highlight: 'is proud of.',
    text: 'Vigilance Homes Residency is a serene, secure, gated community. Pay your levies by M-Pesa, chat with your avenue, register visitors, report issues and see exactly where every shilling goes.',
  },
  announcement: { enabled: false, text: '', link: '' },
  stats: [
    { value: 10, label: 'Avenues', suffix: '' },
    { value: 24, label: 'Hour security', suffix: '/7' },
    { value: 100, label: 'Transparent books', suffix: '%' },
  ],
  poweredBy: { name: 'Paisley Kreatives Agency', url: '' },
};

// Avenues are named by number ("1st Avenue" … "10th Avenue"); the old tree names stay as an alias.
const TREES = ['Acacia', 'Baobab', 'Cedar', 'Jacaranda', 'Mvule', 'Mugumo', 'Nandi Flame', 'Olive', 'Palm', 'Cypress'];
const HUES = ['#01B4BA', '#017A80', '#F08A3C', '#1C2B4A', '#FF7A0F', '#5E9AB3', '#2F7D62', '#A8794A', '#34507A', '#B38A2E'];
export const AVENUES = TREES.map((t, i) => ({
  id: `av${String(i + 1).padStart(2, '0')}`,
  number: i + 1,
  name: `${ordinal(i + 1)} Avenue`,
  short: ordinal(i + 1),
  alias: t,
  color: HUES[i],
  description: `${ordinal(i + 1)} Avenue of Vigilance Homes Residency.`,
  levy: i + 1 === 8 ? 500 : 0, // each avenue's own monthly levy (KES); 0 = the avenue does not bill one
  active: true,
}));
/** The avenue levy wording when no single avenue is in view. */
export const avenueLevyNote = (avenues = AVENUES) => {
  const set = avenues.filter((a) => Number(a.levy) > 0);
  if (!set.length) return 'set by each avenue';
  return `set by each avenue (e.g. KES ${Number(set[0].levy).toLocaleString('en-KE')} on ${set[0].name})`;
};
export const avenueNo = (id) => String(id || '').replace(/\D/g, '').padStart(2, '0');

export const RELATIONSHIPS = [
  ['head', 'Account holder'], ['spouse', 'Spouse'], ['child', 'Son / daughter'], ['parent', 'Parent'], ['sibling', 'Brother / sister'],
  ['relative', 'Other relative'], ['tenant', 'Tenant'], ['caretaker', 'Caretaker / house manager'], ['other', 'Other'],
];
export const relLabel = (v) => (RELATIONSHIPS.find(([k]) => k === v) || [, v || ''])[1];

export const BILL_TYPES = { estate: 'Estate levy', avenue: 'Avenue levy', special: 'Special contribution' };

export const COMPLAINT_CATS = [
  ['security', 'Security'], ['garbage', 'Garbage & waste'], ['roads', 'Roads'], ['streetlights', 'Streetlights'], ['drainage', 'Drainage & sewer'],
  ['water', 'Water'], ['electricity', 'Electricity'], ['noise', 'Noise & neighbours'], ['pets', 'Pets'], ['billing', 'Levies & billing'], ['other', 'Other'],
];
export const NOTICE_CATS = [
  ['general', 'General', 'megaphone'], ['payment', 'Payment reminder', 'wallet'], ['security', 'Security alert', 'siren'],
  ['garbage', 'Garbage collection', 'trash-2'], ['maintenance', 'Maintenance', 'wrench'], ['water', 'Water & utilities', 'droplet'], ['meeting', 'Meeting', 'calendar-days'],
];

/** The fourteen pillars of the system (homepage, admin and docs). */
export const MODULES = [
  { key: 'admin', icon: 'landmark', name: 'Estate Administration', text: 'Ten avenues, avenue admins, households, properties and permissions from one dashboard.' },
  { key: 'finance', icon: 'wallet', name: 'Financial Management', text: 'KES 1,000 estate levy billed monthly, plus each avenue’s own levy where the avenue has one. Avenue levy by M-Pesa with proof checked by the avenue admin; estate levy to the bank, matched from the statement. Receipted automatically.' },
  { key: 'security', icon: 'shield-check', name: 'Security', text: 'Guards, shifts, patrols, incidents, visitors and vehicle logs, with emergency alerts.' },
  { key: 'waste', icon: 'trash-2', name: 'Garbage & Waste', text: 'Collection schedules per avenue, missed-pickup reports and contractor scorecards.' },
  { key: 'maintenance', icon: 'wrench', name: 'Maintenance', text: 'Roads, streetlights, drainage, sewer and water works: requests, work orders, history.' },
  { key: 'residents', icon: 'users-round', name: 'Residents', text: 'Owners, tenants, households, vehicles, emergency contacts and move-in records.' },
  { key: 'complaints', icon: 'message-square', name: 'Complaints & Requests', text: 'Report, categorise, assign, escalate and track to resolution.' },
  { key: 'comms', icon: 'megaphone', name: 'Communication', text: 'Estate and avenue notices with SMS, plus WhatsApp-style avenue groups.' },
  { key: 'contractors', icon: 'hard-hat', name: 'Contractors', text: 'Service providers, contracts, expiry reminders, payments and performance.' },
  { key: 'utilities', icon: 'droplet', name: 'Utilities', text: 'Water, electricity, borehole and pump monitoring, interruptions and spend.' },
  { key: 'projects', icon: 'construction', name: 'Estate Projects', text: 'Budgets, expenditure, contractor assignment and progress to completion.' },
  { key: 'documents', icon: 'folder-open', name: 'Documents & Records', text: 'Contracts, policies, minutes, statements, receipts and invoices.' },
  { key: 'reports', icon: 'chart-column', name: 'Reports & Analytics', text: 'Collections, avenue league table, arrears, expenses and service performance.' },
  { key: 'portal', icon: 'house', name: 'Resident Portal', text: 'Pay, download receipts, register visitors, chat and follow every request.' },
];

export const FAQS = [
  { q: 'How do I sign in to the resident portal?', a: 'With your serial number (for example VHR-03-47JM) and your phone number. First time? Tap “First time? Get my serial” on the sign-in page, enter the phone number the estate has for you, and your serial number arrives by SMS.' },
  { q: 'How is my serial number made?', a: 'VHR, your avenue number, the last two digits of your phone number and your initials: Jane Mwangi on 3rd Avenue with a phone ending 47 gets VHR-03-47JM.' },
  { q: 'What are the monthly levies?', a: 'KES 1,000 to the estate kitty (security and road maintenance). Some avenues also have their own levy, set by that avenue (for example KES 500 a month on 8th Avenue). Everything appears on one statement in your portal.' },
  { q: 'How do I pay?', a: 'Avenue levy: pay by M-Pesa to your avenue (the details are in your portal), then paste the M-Pesa confirmation message under Levies & payments; your avenue admin checks it and your receipt appears. Estate levy: pay to the estate bank account with your serial number as the reference; the office matches it from the bank statement and your receipt appears.' },
  { q: 'Can my spouse or children use the portal?', a: 'Yes. Add them to your household, or they can apply at /apply. Your avenue admin confirms the relationship and they receive their own serial number.' },
  { q: 'Who approves my payments?', a: 'M-Pesa payments made from the portal are confirmed automatically. Payments recorded by code are confirmed by your avenue admin (avenue levy) or the estate treasurer (estate levy), and a receipt appears in your portal.' },
  { q: 'Who can see the avenue group chat?', a: 'Only verified residents of your avenue and your avenue admin. Direct messages are private between the two people.' },
];

// Hall of Fame ("Our Stars"): kinds of achievement. [key, label, icon, colour]
export const STAR_CATS = [
  ['academics', 'Academics', 'graduation-cap', '#01406D'],
  ['sports', 'Sports', 'trophy', '#E8690A'],
  ['arts', 'Arts & music', 'palette', '#FF7A0F'],
  ['business', 'Business', 'briefcase', '#023A5E'],
  ['innovation', 'Science & tech', 'rocket', '#01B4BA'],
  ['service', 'Community service', 'heart-handshake', '#017A80'],
  ['leadership', 'Leadership', 'crown', '#7A5C9E'],
  ['other', 'Other', 'star', '#6A7680'],
];
