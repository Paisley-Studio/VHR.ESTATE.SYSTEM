// The public website's words and pictures, editable by the administrator under Console → Website.
// SITE holds the built-in text and images; the administrator's changes are stored in settings/estate
// under `site` (and the estate's own fields such as email, hero, stats, faqs) and laid over these
// defaults in services/content.js. SITE_SECTIONS describes the editor: one category per page part.
//
// A field whose path starts with "site." is website copy; any other path is a field of settings/estate
// itself (contact details, the hero, the banner, the FAQs) shared with the rest of the system.

const IMG = { gate: '/assets/img/entrance.webp', field: '/assets/img/football.jpg', golf: '/assets/img/golf.jpg', cctv: '/assets/img/cctv.jpg' };

export const SITE = {
  general: {
    hours: [{ day: 'Mon – Fri', time: '8:00 – 17:00' }, { day: 'Saturday', time: '9:00 – 13:00' }, { day: 'Gate & security', time: '24 / 7' }],
    ctaTitle: 'Your home. Your avenue. Your estate.',
    ctaText: 'Sign in with your serial number to pay levies, chat with your avenue and follow every shilling.',
    footerText: 'A serene and secure family estate of ten avenues.',
    footerCredit: 'Ten avenues, one family',
  },
  home: {
    heroImage: IMG.gate, heroImage2: IMG.field, heroImage3: IMG.golf, heroImage4: IMG.cctv,
    heroBadge1: 'Weekend league', heroBadge2: 'Safe streets',
    levyKicker: 'Monthly levies', levyTitle: 'Pay in seconds',
    chatTitle: 'Talk to your avenue', chatText: 'A private group for every avenue, plus one-to-one chats. Photos, documents, voice notes and emoji, just like WhatsApp.',
    securityKicker: 'Day & night', securityTitle: 'Security that watches', securityImage: IMG.cctv,
    securityList: ['Guards, patrols & CCTV', 'Visitor pre-registration', 'One-tap alerts'],
    issuesKicker: 'Report & track', issuesTitle: 'Fixed, not forgotten', issuesText: 'Streetlight out? Missed garbage? Report it with a photo and follow it from "open" to "resolved".',
    issuesTags: ['Roads', 'Lights', 'Water', 'Garbage'],
    familiesEyebrow: 'Made for families', familiesTitle: 'A place your children grow up', familiesHighlight: 'proud', familiesTitleEnd: 'to call home',
    familiesText: 'Green avenues, a guarded gate, weekend football on the field and neighbours who know your name. Vigilance Homes is more than an address: it is a community that looks after its own, and keeps its books open for everyone to see.',
    familiesList: ['Gated & guarded 24/7', 'Field games every weekend', 'Pet-friendly avenues', 'Open, audited accounts', 'Ten close-knit avenues', 'Clean, green & lit at night'],
    familiesImage1: IMG.field, familiesImage2: IMG.golf, familiesImage3: IMG.cctv,
    moneyEyebrow: 'Every shilling, accounted for',
    moneyText: "Levies go to security, garbage collection, streetlights, roads and the avenue's own projects, and every resident can open the estate and avenue reports from their phone.",
    servicesEyebrow: 'One system, the whole estate', servicesTitle: 'Everything Vigilance Homes Runs On',
    gateImage: IMG.gate, gateEyebrow: 'Welcome home', gateTitle: 'Serene & Secure',
    gateText: 'Every visitor registered, every car logged, every guard on the roster. Come home to quiet streets.',
    gateList: ['Visitors pre-registered', 'CCTV at every entrance', 'Guards on call 24/7', 'Vehicles logged in and out'],
    serialEyebrow: 'No sign-up. No passwords.', serialTitle: 'One serial number opens your home',
    serialText: 'When the estate registers your household, you receive a serial number. Sign in with it and your phone number, and everything is there: your statement, receipts, notices, your avenue group.',
    serialImage1: IMG.golf, serialImage2: IMG.gate, serialImage3: IMG.field,
    portalEyebrow: 'Inside the resident portal', portalTitle: 'Pay, Chat, Done.',
    portalText: "Two of the things residents do most, shown live: paying the month's levies, and catching up with the avenue.",
    payTitle: 'Clear your levies\nbefore the kettle boils',
    payText: "Tap Pay, choose the levy, enter the amount and the payment code, and add screenshots if you like. Pay several levies at once. The treasurer's bank statement confirms it and your receipt lands in your portal.",
    chatDemoTitle: 'Your avenue group,\nwithout the strangers',
    chatDemoText: 'A private group for every avenue, plus one-to-one chats. Photos, voice notes and emoji, with only verified households inside.',
    avenuesEyebrow: 'Ten avenues · One family', avenuesTitle: 'Find Your Avenue',
    avenuesText: 'Each avenue has its own admin, its own group and its own levy for its own projects, and together they make the estate.',
    noticesEyebrow: 'Notice board', noticesTitle: "What's Happening",
    faqEyebrow: 'Questions', faqTitle: 'Residents Ask',
  },
  estate: {
    heroEyebrow: '', heroTitle: 'The Estate',
    heroText: 'Vigilance Homes Residency is a gated, guarded residential community. Each avenue runs its own affairs through an avenue admin, and together the avenues fund and run the estate.',
    storyImage: IMG.gate, storyImage2: IMG.field, storyBadge: 'avenues, one community',
    storyEyebrow: 'Our home', storyTitle: 'Serene streets, run by the people who live on them',
    storyText: 'Every household belongs to two communities: its avenue and the estate. Avenues elect an admin who confirms residents, approves the avenue levy and keeps the avenue group. The estate team runs the gate, security, garbage, lighting and roads for everyone.',
    storyList: ['Gated & guarded day and night', 'Avenue admin in every avenue', 'Weekend games on the field', 'Open books for every resident'],
    leviesEyebrow: 'How it works', leviesTitle: 'Two Levies, Full Transparency',
    estateLevyText: 'Security, garbage collection, streetlights, roads, drainage and the estate office. Confirmed by the estate treasurer.',
    avenueLevyTitle: 'Avenue levy · set per avenue',
    avenueLevyText: 'Some avenues run their own kitty (for example the 8th Avenue security levy). It stays with that avenue and is confirmed by its avenue admin.',
    reportsTitle: 'Open reports', reportsText: 'Every resident can open their own statement, their avenue report and the full estate report from the portal.',
    avenuesEyebrow: 'Ten avenues · One family', avenuesTitle: 'The Avenues', avenuesText: 'Each avenue has its own admin, its own group and its own levy, and together they make the estate.',
    securityImage: IMG.cctv, securityImage2: IMG.golf, securityBadge: 'guards, patrols and CCTV',
    securityEyebrow: 'Security', securityTitle: 'Serene, because it is secure',
    securityText: 'A contracted security agency mans the gate and patrols every avenue on a published roster. Visitors are pre-registered by residents and checked in at the gate with a code; vehicles are logged in and out.',
    securityList: ['Guard shifts & patrol logs', 'Visitor codes at the gate', 'Vehicle access records', 'Incident reporting', 'SMS security alerts', 'Monthly performance review'],
  },
  community: {
    heroEyebrow: 'Life at Vigilance Homes', heroTitle: 'Community',
    heroText: 'Football on the field, golf mornings, dogs on their evening walk and neighbours who look out for each other. This is what the levies, the guards and the gate are for.',
    photos: [
      { image: IMG.field, title: 'Weekend football', caption: "Children's league on the field every Saturday" },
      { image: IMG.golf, title: 'Golf mornings', caption: "Residents' golf outings and practice days" },
      { image: IMG.cctv, title: 'Safe streets', caption: 'CCTV and lit avenues after dark' },
    ],
    eyebrow: 'Weekends at VHR', title: 'Where the children play and the neighbours wave',
    text: 'Saturday football on the field, golf mornings, evening walks with the dogs and avenue get-togethers. Tap a photo to see it full size.',
    list: ['Weekend league', 'Golf mornings', 'Pet-friendly avenues', 'Avenue celebrations'],
    togetherEyebrow: 'Together', togetherTitle: 'What Brings Us Together',
    cards: [
      { title: 'Field games', text: 'Football, athletics and family fun days on the estate field, organised by the avenues in turn.' },
      { title: 'Golf & leisure', text: 'Golf mornings and outings for residents who love the green.' },
      { title: 'Pet-friendly', text: 'Dogs are family too. Keep them leashed on the avenues and enjoy the evening walks together.' },
      { title: 'Celebrations', text: "End-of-year parties, children's days and avenue get-togethers, announced in the portal." },
      { title: 'Avenue groups', text: 'Every avenue chats in its own private group, and anyone can message a neighbour directly.' },
      { title: 'Neighbours first', text: 'Lost keys, a lift to school, a hand with groceries: it is all one message away.' },
      { title: 'Clean & green', text: 'Tree planting, clean-up days and a garbage schedule everyone can see.' },
      { title: 'Watching out', text: 'Report anything suspicious in one tap; alerts reach every phone by SMS.' },
    ],
    ctaTitle: 'Be part of it', ctaText: 'Sign in to join your avenue group, see what is coming up and meet your neighbours.',
  },
  contact: {
    heroEyebrow: 'Get in touch', heroTitle: 'Contact the Estate',
    heroText: 'Residents: report issues from your portal so you can track them. Everyone else, the estate office replies within one working day.',
    formTitle: 'Send a message', formText: 'Questions about living here, deliveries, suppliers or anything else.',
    officeLabel: 'Estate office', securityLabel: 'Security, day and night', emailLabel: 'Replies within one working day',
  },
};

const t = (path, label, extra = {}) => ({ name: path, label, ...extra });
const area = (path, label, rows = 3, extra = {}) => ({ name: path, label, type: 'textarea', rows, ...extra });
const img = (path, label, extra = {}) => ({ name: path, label, type: 'image', kind: 'website', ...extra });
const list = (path, label, hint = 'One per line.') => ({ name: path, label, type: 'list', rows: 5, hint });
const sec = (label) => ({ type: 'section', label });

/** The editor's categories: [{ id, label, icon, page, blurb, fields }]. */
export const SITE_SECTIONS = [
  { id: 'contacts', label: 'Contact details', icon: 'phone', page: '/contact', blurb: 'Email, phone numbers and location, shown in the header, footer, contact page and the assistant.', fields: [
    t('email', 'Office email', { type: 'email', span: 6 }), t('phone', 'Office phone', { span: 6 }),
    t('security', 'Security phone (24/7)', { span: 6 }), t('location', 'Location', { span: 6 }),
    t('name', 'Estate name', { span: 6, required: true }), t('motto', 'Motto', { span: 6 }), t('tagline', 'Tagline', { span: 6 }),
    { name: 'site.general.hours', label: 'Office hours', type: 'lines', addLabel: 'Add a line', fields: [{ name: 'day', label: 'Days' }, { name: 'time', label: 'Hours' }] },
  ] },
  { id: 'banner', label: 'Top banner', icon: 'megaphone', page: '/', blurb: 'A short message across the top of every page of the website.', fields: [
    { name: 'announcement.enabled', label: 'Show the banner', type: 'checkbox' }, t('announcement.text', 'Banner text', { span: 8 }), t('announcement.link', 'Banner link (optional)', { span: 4, placeholder: '/notices' }),
  ] },
  { id: 'hero', label: 'Home · top (hero)', icon: 'image', page: '/', blurb: 'The first thing visitors see: headline, text, counters and the four photos.', fields: [
    t('hero.eyebrow', 'Small heading above the title'), t('hero.title', 'Title', { span: 6 }), t('hero.highlight', 'Highlighted words (second line)', { span: 6 }),
    area('hero.text', 'Text'),
    { name: 'stats', label: 'Counters', type: 'lines', addLabel: 'Add a counter', fields: [{ name: 'value', label: 'Number', type: 'number', width: '110px' }, { name: 'suffix', label: 'After it', width: '90px' }, { name: 'label', label: 'Label' }] },
    sec('Photos'),
    img('site.home.heroImage', 'Big circle (main photo)'), img('site.home.heroImage2', 'Small photo 1'), img('site.home.heroImage3', 'Small photo 2'), img('site.home.heroImage4', 'Small photo 3'),
    t('site.home.heroBadge1', 'Badge 1', { span: 6 }), t('site.home.heroBadge2', 'Badge 2', { span: 6 }),
  ] },
  { id: 'home-cards', label: 'Home · four cards', icon: 'layout-grid', page: '/', blurb: 'The row of four cards under the hero.', fields: [
    sec('Card 1 · levies'), t('site.home.levyKicker', 'Small heading', { span: 6 }), t('site.home.levyTitle', 'Title', { span: 6 }),
    sec('Card 2 · avenue chat'), t('site.home.chatTitle', 'Title'), area('site.home.chatText', 'Text', 2),
    sec('Card 3 · security (photo card)'), t('site.home.securityKicker', 'Small heading', { span: 6 }), t('site.home.securityTitle', 'Title', { span: 6 }), img('site.home.securityImage', 'Photo'), list('site.home.securityList', 'Points'),
    sec('Card 4 · issues'), t('site.home.issuesKicker', 'Small heading', { span: 6 }), t('site.home.issuesTitle', 'Title', { span: 6 }), area('site.home.issuesText', 'Text', 2), list('site.home.issuesTags', 'Tags'),
  ] },
  { id: 'home-families', label: 'Home · families & money', icon: 'heart-handshake', page: '/#families', blurb: '"A place your children grow up proud to call home", its photos, and the "every shilling" band.', fields: [
    t('site.home.familiesEyebrow', 'Small heading'), t('site.home.familiesTitle', 'Title (start)', { span: 5 }), t('site.home.familiesHighlight', 'Highlighted word', { span: 3 }), t('site.home.familiesTitleEnd', 'Title (end)', { span: 4 }),
    area('site.home.familiesText', 'Text', 4), list('site.home.familiesList', 'Ticks (up to 6)'),
    img('site.home.familiesImage1', 'Photo 1'), img('site.home.familiesImage2', 'Photo 2'), img('site.home.familiesImage3', 'Photo 3'),
    sec('"Every shilling" band'), t('site.home.moneyEyebrow', 'Heading'), area('site.home.moneyText', 'Text', 3),
  ] },
  { id: 'home-gate', label: 'Home · services & gate', icon: 'door-open', page: '/#gate', blurb: 'The services showcase heading and the big gate section.', fields: [
    t('site.home.servicesEyebrow', 'Services · small heading', { span: 6 }), t('site.home.servicesTitle', 'Services · title', { span: 6 }),
    sec('Gate section'), img('site.home.gateImage', 'Gate photo'), t('site.home.gateEyebrow', 'Small heading', { span: 6 }), t('site.home.gateTitle', 'Title', { span: 6 }),
    area('site.home.gateText', 'Text', 2), list('site.home.gateList', 'Points (up to 4)'),
  ] },
  { id: 'home-serial', label: 'Home · serial & portal', icon: 'key-round', page: '/#serial', blurb: 'How the serial number works, its photos, and the "Pay, Chat, Done" demos.', fields: [
    t('site.home.serialEyebrow', 'Small heading', { span: 6 }), t('site.home.serialTitle', 'Title', { span: 6 }), area('site.home.serialText', 'Text', 3),
    img('site.home.serialImage1', 'Photo 1'), img('site.home.serialImage2', 'Photo 2'), img('site.home.serialImage3', 'Photo 3'),
    sec('Inside the portal'), t('site.home.portalEyebrow', 'Small heading', { span: 6 }), t('site.home.portalTitle', 'Title', { span: 6 }), area('site.home.portalText', 'Text', 2),
    area('site.home.payTitle', 'Paying demo · title', 2, { span: 6, hint: 'A new line starts a new line on the page.' }), area('site.home.chatDemoTitle', 'Chat demo · title', 2, { span: 6 }),
    area('site.home.payText', 'Paying demo · text', 3, { span: 6 }), area('site.home.chatDemoText', 'Chat demo · text', 3, { span: 6 }),
  ] },
  { id: 'home-more', label: 'Home · avenues, notices, FAQ', icon: 'map', page: '/#faq', blurb: 'Headings of the last home sections.', fields: [
    t('site.home.avenuesEyebrow', 'Avenues · small heading', { span: 6 }), t('site.home.avenuesTitle', 'Avenues · title', { span: 6 }), area('site.home.avenuesText', 'Avenues · text', 2),
    t('site.home.noticesEyebrow', 'Notices · small heading', { span: 6 }), t('site.home.noticesTitle', 'Notices · title', { span: 6 }),
    t('site.home.faqEyebrow', 'Questions · small heading', { span: 6 }), t('site.home.faqTitle', 'Questions · title', { span: 6 }),
  ] },
  { id: 'faqs', label: 'Questions (FAQ)', icon: 'circle-help', page: '/#faq', blurb: 'The questions and answers on the home and contact pages (and what the website assistant knows).', fields: [
    { name: 'faqs', label: 'Questions', type: 'lines', addLabel: 'Add a question', fields: [{ name: 'q', label: 'Question', width: '1fr' }, { name: 'a', label: 'Answer', type: 'textarea', width: '2fr' }] },
  ] },
  { id: 'estate', label: 'The Estate page', icon: 'house', page: '/estate', blurb: 'Everything on /estate: the story, the levies, the avenues and security.', fields: [
    t('site.estate.heroEyebrow', 'Small heading (leave empty for "N avenues · one family")', { span: 6 }), t('site.estate.heroTitle', 'Title', { span: 6 }), area('site.estate.heroText', 'Intro text', 3),
    sec('Our home'), img('site.estate.storyImage', 'Main photo'), img('site.estate.storyImage2', 'Second photo'), t('site.estate.storyBadge', 'Badge text (after the number of avenues)'),
    t('site.estate.storyEyebrow', 'Small heading', { span: 6 }), t('site.estate.storyTitle', 'Title', { span: 6 }), area('site.estate.storyText', 'Text', 3), list('site.estate.storyList', 'Ticks'),
    sec('How it works'), t('site.estate.leviesEyebrow', 'Small heading', { span: 6 }), t('site.estate.leviesTitle', 'Title', { span: 6 }),
    area('site.estate.estateLevyText', 'Estate levy card · text', 2), t('site.estate.avenueLevyTitle', 'Avenue levy card · title'), area('site.estate.avenueLevyText', 'Avenue levy card · text', 2),
    t('site.estate.reportsTitle', 'Reports card · title'), area('site.estate.reportsText', 'Reports card · text', 2),
    sec('The avenues'), t('site.estate.avenuesEyebrow', 'Small heading', { span: 6 }), t('site.estate.avenuesTitle', 'Title', { span: 6 }), area('site.estate.avenuesText', 'Text', 2),
    sec('Security'), img('site.estate.securityImage', 'Main photo'), img('site.estate.securityImage2', 'Second photo'), t('site.estate.securityBadge', 'Badge text (after 24/7)'),
    t('site.estate.securityEyebrow', 'Small heading', { span: 6 }), t('site.estate.securityTitle', 'Title', { span: 6 }), area('site.estate.securityText', 'Text', 3), list('site.estate.securityList', 'Ticks'),
  ] },
  { id: 'community', label: 'Community page', icon: 'users-round', page: '/community', blurb: 'Everything on /community: photos, text and the eight "together" cards.', fields: [
    t('site.community.heroEyebrow', 'Small heading', { span: 6 }), t('site.community.heroTitle', 'Title', { span: 6 }), area('site.community.heroText', 'Intro text', 3),
    { name: 'site.community.photos', label: 'Photos (tap to enlarge on the page)', type: 'lines', addLabel: 'Add a photo', fields: [{ name: 'image', label: 'Photo', type: 'image', kind: 'website', width: '2fr' }, { name: 'title', label: 'Title' }, { name: 'caption', label: 'Caption' }] },
    t('site.community.eyebrow', 'Small heading', { span: 6 }), t('site.community.title', 'Title', { span: 6 }), area('site.community.text', 'Text', 3), list('site.community.list', 'Ticks'),
    sec('What brings us together'), t('site.community.togetherEyebrow', 'Small heading', { span: 6 }), t('site.community.togetherTitle', 'Title', { span: 6 }),
    { name: 'site.community.cards', label: 'Cards', type: 'lines', addLabel: 'Add a card', fields: [{ name: 'title', label: 'Title', width: '1fr' }, { name: 'text', label: 'Text', type: 'textarea', width: '2fr' }] },
    sec('Closing band'), t('site.community.ctaTitle', 'Title', { span: 6 }), t('site.community.ctaText', 'Text', { span: 6 }),
  ] },
  { id: 'contact', label: 'Contact page', icon: 'mail', page: '/contact', blurb: 'The words on /contact (the email and phones are under Contact details).', fields: [
    t('site.contact.heroEyebrow', 'Small heading', { span: 6 }), t('site.contact.heroTitle', 'Title', { span: 6 }), area('site.contact.heroText', 'Intro text', 2),
    t('site.contact.formTitle', 'Form title', { span: 6 }), t('site.contact.formText', 'Form text', { span: 6 }),
    t('site.contact.officeLabel', 'Under the office phone', { span: 4 }), t('site.contact.securityLabel', 'Under the security phone', { span: 4 }), t('site.contact.emailLabel', 'Under the email', { span: 4 }),
  ] },
  { id: 'footer', label: 'Footer & closing band', icon: 'link', page: '/#footer', blurb: 'The closing band on most pages and the footer text.', fields: [
    t('site.general.ctaTitle', 'Closing band · title'), area('site.general.ctaText', 'Closing band · text', 2),
    area('site.general.footerText', 'Footer · about the estate', 2), t('site.general.footerCredit', 'Footer · small line'),
    t('poweredBy.name', 'Built by (credit)', { span: 6 }), t('poweredBy.url', 'Credit link', { span: 6 }),
  ] },
];

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
/** Defaults overlaid with saved values: saved arrays replace defaults only when they have items. */
export function mergeSite(base, saved) {
  if (!isObj(saved)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(saved)) {
    if (isObj(v) && isObj(base[k])) out[k] = mergeSite(base[k], v);
    else if (Array.isArray(v)) { if (v.length) out[k] = v; }
    else if (v !== null && v !== undefined && v !== '') out[k] = v;
    else if (!(k in base)) out[k] = v;
  }
  return out;
}
