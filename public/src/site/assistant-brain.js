// Built-in answer engine for the website assistant ("Ask VHR"): no network, no DOM. Used by the Worker
// when the Claude API is not configured (or fails), and by the browser as an instant fallback.
// answer(question) → { text, actions: [[label, href], …] }
import { ESTATE, AVENUES, FAQS, avenueLevyNote } from '../config/estate.js';

// The live contact details (Console → Website → Contact details): the browser's chatbot passes them in
// with useEstate(). This file is also bundled into the Worker, so it must not import browser services.
let LIVE = ESTATE;
export const useEstate = (e) => { if (e) LIVE = e; };

const norm = (s) => ` ${String(s || '').toLowerCase().replace(/[^a-z0-9@+ ]+/g, ' ').replace(/\s+/g, ' ')} `;
const has = (q, ...words) => words.some((w) => q.includes(` ${w}`));
const kes = (n) => `KES ${Number(n).toLocaleString('en-KE')}`;
const L = ESTATE.levies;

const INTENTS = [
  { id: 'greet', test: (q) => /^ (hi|hello|hey|habari|jambo|good (morning|afternoon|evening))\b/.test(q) && q.trim().split(' ').length <= 4,
    reply: () => ['Hello and karibu! I\'m the Vigilance Homes assistant. Ask me about signing in with your serial number, paying levies by M-Pesa, your avenue group, visitors, security or living at the estate.', [['Resident sign-in', '/signin'], ['The estate', '/estate']]] },
  { id: 'thanks', test: (q) => has(q, 'thank', 'thanks', 'asante', 'appreciate'), reply: () => ['You\'re welcome! Anything else I can help with?', []] },
  { id: 'serial', test: (q) => has(q, 'serial', 'vhr ', 'code', 'number made', 'initials'),
    reply: () => ['Your serial number is **VHR, your avenue number, the last two digits of your phone and your initials**. Jane Mwangi on Avenue 3 with a phone ending 47 gets **VHR-03-47JM**. The estate office issues it when your household is registered.', [['Sign in with my serial', '/signin']]] },
  { id: 'signin', test: (q) => has(q, 'sign in', 'signin', 'login', 'log in', 'portal', 'account', 'password', 'access'),
    reply: () => ['Residents sign in with their **serial number and phone number**: no account to create and no password to forget. Family members and tenants apply for their own access and the avenue admin confirms the relationship.', [['Resident sign-in', '/signin'], ['Apply for access', '/apply']]] },
  { id: 'family', test: (q) => has(q, 'family', 'spouse', 'wife', 'husband', 'child', 'children', 'tenant', 'relative', 'apply', 'application'),
    reply: () => ['Family members and tenants apply at **/apply** with the household\'s serial number. Your avenue admin checks the relationship and confirms it; the applicant then sees the approval and gets their own serial to sign in.', [['Apply for access', '/apply'], ['Check my application', '/apply/status']]] },
  { id: 'pay', test: (q) => has(q, 'pay', 'mpesa', 'm pesa', 'paybill', 'till', 'bank', 'payment', 'receipt', 'stk', 'arrears', 'balance', 'statement', 'proof', 'message'),
    reply: () => ['**Avenue levy:** pay by M-Pesa to your avenue (the till, paybill or number is shown in your portal), then open **Levies & payments** and paste the M-Pesa confirmation message. Your avenue admin checks it and your receipt appears.\n**Estate levy:** pay to the estate bank account with your **serial number as the reference**. The estate office imports the bank statement, matches your payment and your receipt appears automatically.', [['Pay my levies', '/signin']]] },
  { id: 'levies', test: (q) => has(q, 'levy', 'levies', 'fee', 'fees', 'how much', 'monthly', 'charge', 'cost', 'due'),
    reply: () => [`Every household pays **${kes(L.estate)} to the estate** (security, garbage, lighting, roads) each month, plus an avenue levy ${avenueLevyNote(AVENUES)}, due by the ${L.dueDay}th. Both are on one statement in the portal.`, [['Pay my levies', '/signin']]] },
  { id: 'chat', test: (q) => has(q, 'chat', 'group', 'whatsapp', 'message', 'neighbour', 'neighbor'),
    reply: () => ['Every avenue has its own private group, and every resident can message any neighbour one to one, with photos, documents, voice notes and emoji. Only verified residents can join.', [['Open my avenue chat', '/signin']]] },
  { id: 'visitors', test: (q) => has(q, 'visitor', 'visitors', 'guest', 'guests', 'gate pass', 'delivery'),
    reply: () => ['Register visitors in advance from the portal: they get a code that the guards check at the gate, and every car is logged in and out.', [['Register a visitor', '/signin']]] },
  { id: 'security', test: (q) => has(q, 'security', 'guard', 'guards', 'safe', 'cctv', 'patrol', 'emergency', 'alarm', 'theft'),
    reply: () => [`The gate is staffed day and night, with guard patrols and CCTV. Call security on **${LIVE.security}** at any time; security alerts reach every resident by SMS.`, [['How we keep you safe', '/estate#security'], ['Call security', `tel:${ESTATE.security.replace(/[^\d+]/g, '')}`]]] },
  { id: 'issue', test: (q) => has(q, 'report', 'complaint', 'complain', 'issue', 'problem', 'broken', 'streetlight', 'water', 'garbage', 'repair', 'pothole'),
    reply: () => ['Report it from your portal with a photo: streetlights, water, roads, garbage or anything else. You can follow it from "open" to "resolved", and the estate team is notified straight away.', [['Report an issue', '/signin'], ['Contact the office', '/contact']]] },
  { id: 'avenues', test: (q) => has(q, 'avenue', 'avenues', 'admin', 'street'),
    reply: () => [`The estate has ${AVENUES.length} avenues: ${AVENUES.map((a) => a.name.replace(/ Avenue$/, '')).join(', ')}. Each has its own avenue admin, group chat and avenue levy for its own projects.`, [['The avenues', '/estate#avenues']]] },
  { id: 'reports', test: (q) => has(q, 'report', 'reports', 'accounts', 'transparent', 'spent', 'spending', 'budget', 'books', 'money'),
    reply: () => ['Every resident can open their own statement, their avenue report and the full estate report from the portal: what came in, what was spent and on what.', [['Sign in', '/signin']]] },
  { id: 'stars', test: (q) => has(q, 'star', 'stars', 'hall of fame', 'fame', 'nominate', 'achievement'),
    reply: () => ['**Our Stars** is the VHR Hall of Fame: residents whose achievements make the estate proud. Know someone who belongs there? Nominate them through the contact form.', [['Our Stars', '/stars'], ['Nominate someone', '/contact?topic=nomination']]] },
  { id: 'buy', test: (q) => has(q, 'buy', 'rent', 'house for', 'houses', 'vacancy', 'available house', 'move in', 'live here'),
    reply: () => ['For buying or renting a home at Vigilance Homes, send a message to the estate office and choose "Buying or renting a home".', [['Contact the office', '/contact']]] },
  { id: 'app', test: (q) => has(q, 'app', 'install', 'download', 'phone app', 'android', 'iphone'),
    reply: () => ['You can install VHR like an app: tap **Get the app** in the footer (or "Add to Home screen" in your browser menu) and it opens straight to your portal.', []] },
  { id: 'contact', test: (q) => has(q, 'contact', 'email', 'phone', 'call', 'office', 'hours', 'location', 'where', 'address'),
    reply: () => [`The estate office is on **${LIVE.phone}** and **${LIVE.email}** (Mon–Fri 8:00–17:00, Sat 9:00–13:00). Security is on **${LIVE.security}** day and night. Location: ${ESTATE.location}.`, [['Contact page', '/contact']]] },
];

export function answer(question) {
  const q = norm(question);
  const intent = INTENTS.find((i) => i.test(q));
  if (intent) { const [text, actions] = intent.reply(); return { text, actions, intent: intent.id }; }
  const faq = FAQS.find((f) => { const words = norm(f.q).split(' ').filter((w) => w.length > 4); return words.filter((w) => q.includes(` ${w} `)).length >= 2; });
  if (faq) return { text: faq.a, actions: [['Resident sign-in', '/signin']], intent: 'faq' };
  return {
    text: 'Good question. I may not have the full answer, but the estate office will. Send it through the contact form and they reply within one working day. Meanwhile, ask me about serial numbers, levies, M-Pesa, visitors, security or your avenue group.',
    actions: [['Ask the office', '/contact'], ['Resident sign-in', '/signin']],
    intent: 'fallback',
  };
}

export const SUGGESTIONS = ['How do I sign in?', 'How much are the levies?', 'How do I pay my levies?', 'How do I register a visitor?', 'How does my family get access?', 'Who do I call for security?'];
