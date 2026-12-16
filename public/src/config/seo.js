// Search and AI-discovery metadata for the public website: one source for the live app (core/seo.js
// updates <head> on every navigation) and for `npm run seo` (tools/seo.mjs writes a pre-rendered HTML
// file per page, so crawlers that do not run JavaScript — link previews, GPTBot, ClaudeBot,
// PerplexityBot — still read real content). Pure data and functions: no DOM, safe to import in Node.
//
// Only facts that are true belong here. Add the street address, map pin and office phone to PLACE
// once confirmed; until then they are left out rather than guessed.

export const ORIGIN = 'https://www.vhr.estate';
/** The address for links people are sent (onboarding, gate sign-in, visitor passes): www.vhr.estate, or this machine while developing. */
export const siteOrigin = () => (typeof location !== 'undefined' && /^(localhost|127\.|\[::1\])/.test(location.hostname) ? location.origin : ORIGIN);
export const SITE_NAME = 'Vigilance Homes Residency';
const OG_IMAGE = { url: '/assets/img/og-vigilance-homes.jpg', width: 1200, height: 630, alt: 'Vigilance Homes Residency: the estate gate, “Serene & Secure”, with the gold Vigilance Homes logo' };
const GATE_IMAGE = { url: '/assets/img/entrance.jpg', width: 1448, height: 1086, alt: 'The Vigilance Homes Residency main gate, “Serene & Secure”' };

export const PLACE = {
  locality: 'Nairobi',
  region: 'Nairobi County',
  country: 'KE',
  email: 'info@vhr.estate',
  // streetAddress: '', telephone: '', geo: { latitude: 0, longitude: 0 }, hasMap: '',
};

const NAV = [
  ['/', 'Home'], ['/estate', 'The estate'], ['/community', 'Community'], ['/notices', 'Notices'],
  ['/stars', 'Our Stars'], ['/contact', 'Contact'], ['/signin', 'Resident sign-in'],
];

const FAQ = [
  ['Where is Vigilance Homes Residency?', 'Vigilance Homes Residency is a gated family estate of ten avenues in Nairobi, Kenya.'],
  ['Is Vigilance Homes Residency secure?', 'Yes. A contracted security agency mans the gate and patrols every avenue around the clock on a published roster. Visitors are pre-registered by residents and checked in at the gate with a code, vehicles are logged in and out, and the entrances are covered by CCTV.'],
  ['What are the monthly levies at Vigilance Homes?', 'KES 1,000 a month to the estate kitty for security and road maintenance. Some avenues also set their own levy (for example KES 500 a month on 8th Avenue). Every household sees one statement in the resident portal.'],
  ['How do residents pay levies?', 'Avenue levies are paid by M-Pesa and the confirmation message is pasted into the resident portal for the avenue admin to confirm. The estate levy is paid to the residents association’s bank account (Paybill 972900) with the household serial number as the reference; the office matches it from the bank statement and a receipt appears in the portal.'],
  ['How do I sign in to the resident portal?', 'With your serial number (for example VHR-03-47JM) and your phone number. First time? Tap “First time? Get my serial” on the sign-in page and your serial number arrives by SMS.'],
  ['Can family members and tenants use the portal?', 'Yes. The account holder adds them to the household, or they apply at vhr.estate/apply. The avenue admin confirms the relationship and each person gets their own serial number.'],
  ['Who runs the estate?', 'Each of the ten avenues elects an admin who confirms residents, approves the avenue levy and keeps the avenue group. The estate team, under the Vigilance Homes Residents Association, runs the gate, security, garbage collection, streetlights and roads for everyone, and publishes where every shilling goes.'],
];

/** Public pages: path → metadata and the crawler-readable content. `index: false` keeps a page out. */
export const PAGES = {
  '/': {
    title: 'Vigilance Homes Residency | Secure Gated Estate, Nairobi',
    description: 'Vigilance Homes Residency is a serene, secure gated family estate of ten avenues in Nairobi, Kenya: 24/7 guarded gate, CCTV, pre-registered visitors, M-Pesa levies and open books.',
    h1: 'Vigilance Homes Residency: a home your family is proud of',
    image: GATE_IMAGE, priority: 1.0, changefreq: 'weekly',
    sections: [
      ['Serene & secure family living in Nairobi', 'Vigilance Homes Residency is a serene, secure, gated community of ten avenues and one family. Residents pay their levies by M-Pesa, chat with their avenue, register visitors, report issues and see exactly where every shilling goes.'],
      ['Security you can see', 'Visitors are pre-registered, CCTV covers every entrance, guards are on call 24/7 and vehicles are logged in and out at the gate.'],
      ['A place your children grow up', 'Saturday football on the field, residents’ golf mornings, evening walks and avenue get-togethers.'],
      ['One serial number opens your home', 'Every resident signs in to the portal with a personal serial number and their phone: pay levies, download receipts, follow requests and talk to neighbours in the avenue group.'],
    ],
    faq: true,
  },
  '/estate': {
    title: 'The Estate: 10 Avenues & 24/7 Security | Vigilance Homes',
    description: 'How Vigilance Homes Residency works: ten avenues with elected admins, a guarded gate and patrols, pre-registered visitors, and two transparent levies (estate KES 1,000 a month).',
    h1: 'Serene streets, run by the people who live on them',
    image: GATE_IMAGE, priority: 0.9, changefreq: 'monthly', crumb: 'The estate',
    sections: [
      ['Two communities, one home', 'Every household belongs to two communities: its avenue and the estate. Avenues elect an admin who confirms residents, approves the avenue levy and keeps the avenue group. The estate team runs the gate, security, garbage, lighting and roads for everyone.'],
      ['Two levies, full transparency', 'The estate levy is KES 1,000 a month for security and road maintenance. Each avenue may also set its own levy for its own needs and projects, kept in a separate account. Every payment is receipted and reported.'],
      ['The avenues', 'Ten avenues, 1st Avenue to 10th Avenue. Each has its own admin, its own group and its own levy, and together they make the estate.'],
      ['Serene, because it is secure', 'A contracted security agency mans the gate and patrols every avenue on a published roster. Visitors are pre-registered by residents and checked in at the gate with a code; vehicles are logged in and out.'],
    ],
  },
  '/community': {
    title: 'Community Life: Football & Golf | Vigilance Homes',
    description: 'Life at Vigilance Homes Residency, Nairobi: Saturday football on the estate field, golf mornings, evening walks, safe lit avenues and neighbours who know each other.',
    h1: 'Where the children play and the neighbours wave',
    image: { url: '/assets/img/football.jpg', width: 640, height: 1136, alt: 'Children’s football on the Vigilance Homes estate field' }, priority: 0.8, changefreq: 'monthly', crumb: 'Community',
    sections: [
      ['What brings us together', 'Saturday football on the field, golf mornings, evening walks with the dogs and avenue get-togethers.'],
      ['Weekend football', 'A children’s league on the estate field every Saturday.'],
      ['Golf mornings', 'Residents’ golf outings and practice days.'],
      ['Safe streets', 'CCTV and lit avenues after dark.'],
    ],
    gallery: [['/assets/img/football.jpg', 'Weekend football on the estate field'], ['/assets/img/golf.jpg', 'Residents’ golf mornings'], ['/assets/img/cctv.jpg', 'CCTV and lit avenues after dark']],
  },
  '/notices': {
    title: 'Estate Notices | Vigilance Homes Residency',
    description: 'Latest notices from Vigilance Homes Residency: security alerts, garbage collection, maintenance, water and utilities, meetings and levy reminders.',
    h1: 'Estate notices', priority: 0.7, changefreq: 'daily', crumb: 'Notices',
    sections: [['What’s happening at the estate', 'Security alerts, garbage collection days, maintenance works, water and power interruptions, meetings and payment reminders from the estate team and the avenues.']],
  },
  '/stars': {
    title: 'Our Stars: Hall of Fame | Vigilance Homes Residency',
    description: 'The Vigilance Homes Hall of Fame celebrates residents who made the estate proud in academics, sports, the arts, business, science, leadership and community service.',
    h1: 'Our Stars: the Vigilance Homes Hall of Fame', priority: 0.6, changefreq: 'monthly', crumb: 'Our Stars',
    sections: [
      ['Every star, one estate', 'Top of the class, a national team call-up, a business that took off, a life spent serving others. The estate gathers the stories of residents who have done remarkable things.'],
      ['Nominate a neighbour who made us proud', 'If they live (or grew up) at Vigilance Homes, tell us about them.'],
    ],
  },
  '/contact': {
    title: 'Contact Vigilance Homes Residency | Estate Office, Nairobi',
    description: 'Contact the Vigilance Homes Residency estate office in Nairobi about living here, deliveries, suppliers or resident portal access. Answers to residents’ common questions.',
    h1: 'Contact Vigilance Homes Residency', priority: 0.8, changefreq: 'monthly', crumb: 'Contact',
    sections: [['Send a message', 'Questions about living here, deliveries, suppliers or anything else. Email info@vhr.estate or use the form.']],
    faq: true,
  },
  '/privacy': {
    title: 'Privacy Notice | Vigilance Homes Residency',
    description: 'How Vigilance Homes Residency collects, uses and protects residents’ personal data under the Kenya Data Protection Act, 2019.',
    h1: 'Privacy notice', priority: 0.3, changefreq: 'yearly', crumb: 'Privacy',
    sections: [['Your data', 'How the residents association collects, uses, stores and protects residents’ personal data, and the rights residents have under the Kenya Data Protection Act, 2019.']],
  },
  '/terms': {
    title: 'Terms and Conditions | Vigilance Homes Residency',
    description: 'The terms for using the Vigilance Homes Residency website and resident portal.',
    h1: 'Terms and conditions', priority: 0.3, changefreq: 'yearly', crumb: 'Terms',
    sections: [['Using the portal', 'The terms that apply to the Vigilance Homes Residency website, the resident portal and the avenue groups.']],
  },
  '/paisley': {
    title: 'Estate Management System, Kenya | Paisley Kreatives',
    description: 'The estate management system behind Vigilance Homes: M-Pesa and bank levies that reconcile, gate and visitor security, leaders’ offices and avenue chat. Built for Kenyan estates. Try the live demo.',
    h1: 'Estate management systems, built for Kenyan estates',
    image: OG_IMAGE, priority: 0.7, changefreq: 'monthly', crumb: 'Paisley Kreatives', brand: 'paisley',
    sections: [
      ['The system behind Vigilance Homes', 'Payments that reconcile against the bank, security at the gate, an office for every leader, and one place where the whole estate talks. Built for Kenyan estates. Ready for yours.'],
      ['Try it on your own estate', 'Name your estate, choose your avenues and levy, and a working system is built in seconds with sample residents and payments: the admin console, a resident’s portal, the treasurer’s office and the gate. Everything is deleted after one hour.'],
      ['Secure by design', 'Runs on Cloudflare and Google Firebase. Data is encrypted in transit and at rest, every sensitive action is checked on the server, and committee accounts use two-step verification.'],
    ],
  },
};

const abs = (u) => (u.startsWith('http') ? u : ORIGIN + u);
const canonicalOf = (path) => ORIGIN + (path === '/' ? '/' : path);

export const navLinks = NAV;
export const faqItems = FAQ;

/** Head metadata for a path (null when the path is not a public SEO page). */
export function metaFor(path) {
  const p = PAGES[path];
  if (!p) return null;
  const image = p.image || OG_IMAGE;
  const social = p.brand === 'paisley' ? OG_IMAGE : (path === '/' || !p.image ? OG_IMAGE : image);
  return { path, title: p.title, description: p.description, canonical: canonicalOf(path), image: { ...social, url: abs(social.url) }, robots: p.index === false ? 'noindex, follow' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1' };
}

/** schema.org JSON-LD graph for a path. */
export function jsonLdFor(path) {
  const p = PAGES[path];
  if (!p) return null;
  const org = {
    '@type': 'Organization',
    '@id': `${ORIGIN}/#organization`,
    name: 'Vigilance Homes Residents Association',
    alternateName: ['Vigilance Homes Residency', 'Vigilance Homes', 'VHR'],
    url: `${ORIGIN}/`,
    email: PLACE.email,
    ...(PLACE.telephone ? { telephone: PLACE.telephone } : {}),
    slogan: 'Building a better tomorrow',
    logo: { '@type': 'ImageObject', '@id': `${ORIGIN}/#logo`, url: abs('/assets/brand/logo-dark.png'), contentUrl: abs('/assets/brand/logo-dark.png'), width: 640, height: 282, caption: 'Vigilance Homes, building a better tomorrow' },
    image: { '@id': `${ORIGIN}/#logo` },
    areaServed: { '@type': 'City', name: 'Nairobi' },
  };
  const address = { '@type': 'PostalAddress', addressLocality: PLACE.locality, addressRegion: PLACE.region, addressCountry: PLACE.country, ...(PLACE.streetAddress ? { streetAddress: PLACE.streetAddress } : {}) };
  const estate = {
    '@type': 'GatedResidenceCommunity',
    '@id': `${ORIGIN}/#estate`,
    name: SITE_NAME,
    alternateName: ['Vigilance Homes', 'VHR'],
    description: 'A serene, secure gated family estate of ten avenues in Nairobi, Kenya, run by its residents association with a guarded gate, patrols, CCTV, pre-registered visitors and transparent levies.',
    slogan: 'Serene & Secure',
    url: `${ORIGIN}/`,
    logo: { '@id': `${ORIGIN}/#logo` },
    image: [abs(GATE_IMAGE.url), abs('/assets/img/football.jpg'), abs('/assets/img/golf.jpg'), abs('/assets/img/cctv.jpg')],
    photo: { '@type': 'ImageObject', contentUrl: abs(GATE_IMAGE.url), width: GATE_IMAGE.width, height: GATE_IMAGE.height, caption: GATE_IMAGE.alt },
    address,
    ...(PLACE.telephone ? { telephone: PLACE.telephone } : {}),
    ...(PLACE.geo ? { geo: { '@type': 'GeoCoordinates', ...PLACE.geo } } : {}),
    ...(PLACE.hasMap ? { hasMap: PLACE.hasMap } : {}),
    containedInPlace: { '@type': 'City', name: 'Nairobi', containedInPlace: { '@type': 'Country', name: 'Kenya' } },
    amenityFeature: ['24/7 guarded gate', 'Security patrols on every avenue', 'CCTV at the entrances', 'Pre-registered visitor passes', 'Vehicle log at the gate', 'Lit avenues', 'Football field', 'Garbage collection', 'Resident portal with M-Pesa payments']
      .map((name) => ({ '@type': 'LocationFeatureSpecification', name, value: true })),
    publicAccess: false,
    containsPlace: Array.from({ length: 10 }, (_, i) => ({ '@type': 'Place', name: `${i + 1}${[, 'st', 'nd', 'rd'][i + 1] || 'th'} Avenue, Vigilance Homes Residency` })),
    parentOrganization: { '@id': `${ORIGIN}/#organization` },
  };
  const website = { '@type': 'WebSite', '@id': `${ORIGIN}/#website`, url: `${ORIGIN}/`, name: SITE_NAME, alternateName: ['Vigilance Homes', 'VHR'], inLanguage: 'en-KE', publisher: { '@id': `${ORIGIN}/#organization` }, about: { '@id': `${ORIGIN}/#estate` } };
  const m = metaFor(path);
  const page = {
    '@type': path === '/contact' ? ['WebPage', 'ContactPage'] : path === '/' ? ['WebPage', 'AboutPage'] : 'WebPage',
    '@id': `${m.canonical}#webpage`, url: m.canonical, name: p.title, description: p.description, inLanguage: 'en-KE',
    isPartOf: { '@id': `${ORIGIN}/#website` }, about: { '@id': p.brand === 'paisley' ? `${ORIGIN}/paisley#agency` : `${ORIGIN}/#estate` },
    primaryImageOfPage: { '@type': 'ImageObject', contentUrl: abs((p.image || OG_IMAGE).url), caption: (p.image || OG_IMAGE).alt },
    breadcrumb: { '@id': `${m.canonical}#breadcrumb` },
  };
  const crumbs = { '@type': 'BreadcrumbList', '@id': `${m.canonical}#breadcrumb`, itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` }, ...(path === '/' ? [] : [{ '@type': 'ListItem', position: 2, name: p.crumb || p.h1, item: m.canonical }])] };
  const graph = [org, estate, website, page, crumbs];
  if (p.faq) graph.push({ '@type': 'FAQPage', '@id': `${m.canonical}#faq`, isPartOf: { '@id': `${m.canonical}#webpage` }, mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  if (p.brand === 'paisley') {
    graph.push({ '@type': 'Organization', '@id': `${ORIGIN}/paisley#agency`, name: 'Paisley Kreatives Agency', url: `${ORIGIN}/paisley`, description: 'Builds estate management systems and websites for Kenyan estates and organisations.', areaServed: { '@type': 'Country', name: 'Kenya' } });
    graph.push({ '@type': 'SoftwareApplication', '@id': `${ORIGIN}/paisley#software`, name: 'Paisley estate management system', applicationCategory: 'BusinessApplication', operatingSystem: 'Web, Android, iOS (installable web app)', description: 'Estate management for Kenyan estates: M-Pesa and bank levy reconciliation, receipts, arrears, gate and visitor passes, security, avenue chat, notices and leaders’ offices.', author: { '@id': `${ORIGIN}/paisley#agency` }, url: `${ORIGIN}/paisley`, featureList: ['M-Pesa levy payments', 'Bank statement reconciliation', 'Automatic receipts', 'Arrears and reports', 'Gate visitor passes with QR codes', 'Security rosters and incidents', 'Avenue group chat', 'Notices with SMS'] });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
