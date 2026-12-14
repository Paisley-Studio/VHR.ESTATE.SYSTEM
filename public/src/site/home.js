// Home page. Arrangement from Design Materials/Design-Inspo (hero copy + big circle, a row of four
// cards, text beside organic image shapes, tall pill photos with avatars, a long feature pill and a
// closing grid of cards), animated with Pamela's motion system (load-ups, scroll reveals, counters,
// ticker, the cycling capsule) and two live "phone" demos: paying a levy (sent for review, approved from the bank statement) and the avenue chat.
// The estate gate fills the big hero circle.
import { html, mount, $, $$ } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { sitePage, ctaBand, faqList } from './layout.js';
import { money, fmtDate } from '../core/format.js';
import { isResident } from '../core/session.js';

const FEATURE6 = ['finance', 'security', 'comms', 'maintenance', 'waste', 'reports'];
// Showcase colours (palette: ice blue + charcoal, with the gold/camel/sage accents) and row tags.
const TONES = ['#01406D', '#023A5E', '#017A80', '#E8690A', '#01B4BA', '#FF7A0F'];
const TAGS = { finance: 'Levies · Receipts', security: 'Gate · Patrols', comms: 'Notices · Chat', maintenance: 'Roads · Lights', waste: 'Pickups · Recycling', reports: 'Estate · Avenue' };

export default async function home({ el, path }) {
  let MODS = [];
  const page = await sitePage(el, path, (c) => {
    const { estate, avenues, modules, notices, faqs } = c;
    // Avenue levies differ per avenue: the illustrations use the highest one set (e.g. 8th Avenue's KES 500).
    const L = { ...estate.levies, avenue: Math.max(0, ...avenues.map((a) => Number(a.levy) || 0)) || 500 };
    MODS = FEATURE6.map((k) => modules.find((m) => m.key === k)).filter(Boolean);
    const ticker = modules.map((m) => m.name);
    return html`
      <section class="site-hero vhr-hero">
        <div class="site-wrap hero-grid">
          <div class="hero-copy">
            <span class="eyebrow load-up" style="--d-delay:.05s">${icon('trees')}${estate.hero.eyebrow}</span>
            <h1 class="load-up" style="--d-delay:.12s">${estate.hero.title}<br><span class="hl">${estate.hero.highlight}</span></h1>
            <p class="load-up" style="--d-delay:.2s">${estate.hero.text}</p>
            <div class="hero-cta load-up" style="--d-delay:.28s">
              <a class="pill pill-shine" href="${isResident() ? '/portal' : '/signin'}">${icon('log-in')}${isResident() ? 'Open my portal' : 'Resident sign-in'}</a>
              <a class="pill pill-outline" href="/estate">${icon('map')}Explore the estate</a>
            </div>
            <div class="hero-proof load-up" style="--d-delay:.36s">
              ${estate.stats.map((s) => html`<div><b data-count="${s.value}" data-suffix="${s.suffix || ''}">0</b><span>${s.label}</span></div>`)}
            </div>
          </div>
          <div class="hero-cluster load-scale" style="--d-delay:.15s">
            <span class="hc-glow" aria-hidden="true"></span>
            <figure class="hc hc-gate"><img src="/assets/img/entrance.webp" alt="The Vigilance Homes gate" width="1448" height="1086" fetchpriority="high"></figure>
            <figure class="hc hc-field"><img src="/assets/img/football.jpg" alt="The estate football field" loading="lazy"></figure>
            <figure class="hc hc-golf"><img src="/assets/img/golf.jpg" alt="Golf mornings" loading="lazy"></figure>
            <figure class="hc hc-cctv"><img src="/assets/img/cctv.jpg" alt="CCTV at the estate" loading="lazy"></figure>
            <span class="hc-badge hb-1">${icon('trophy')}<b>Weekend league</b></span>
            <span class="hc-badge hb-2">${icon('shield-check')}<b>Safe streets</b></span>
          </div>
        </div>
      </section>

      <section class="quick">
        <div class="site-wrap quick-grid">
          <article class="q-card q-solid reveal-left">
            <div class="q-top"><div><span class="q-kicker">Monthly levies</span><h3>Pay in seconds</h3></div><span class="q-icon">${icon('smartphone')}</span></div>
            <dl><dt>Estate levy</dt><dd>${money(L.estate)} / month</dd><dt>Avenue levy</dt><dd>Set by each avenue</dd><dt>Due by</dt><dd>The ${L.dueDay}th of each month</dd></dl>
            <a class="pill pill-light pill-sm" href="${isResident() ? '/portal/payments?pay=1' : '/signin'}">${icon('wallet')}Pay levies</a>
          </article>
          <article class="q-card reveal-right" style="--d-delay:.08s">
            <div class="q-top"><div><span class="q-kicker">${avenues.length} avenue groups</span><h3>Talk to your avenue</h3></div><span class="q-icon">${icon('messages-square')}</span></div>
            <p>A private group for every avenue, plus one-to-one chats. Photos, documents, voice notes and emoji, just like WhatsApp.</p>
            <a class="pill pill-sm" href="/signin">${icon('message-circle')}Open the chat</a>
          </article>
          <article class="q-card q-photo reveal-left" style="--d-delay:.16s">
            <img src="/assets/img/cctv.jpg" alt="Estate CCTV camera at dusk" loading="lazy">
            <div class="q-top"><div><span class="q-kicker">Day &amp; night</span><h3>Security that watches</h3></div><span class="q-icon">${icon('cctv')}</span></div>
            <ul class="q-list"><li>${icon('shield-check')}Guards, patrols &amp; CCTV</li><li>${icon('id-card')}Visitor pre-registration</li><li>${icon('siren')}One-tap alerts</li></ul>
          </article>
          <article class="q-card reveal-right" style="--d-delay:.24s">
            <div class="q-top"><div><span class="q-kicker">Report &amp; track</span><h3>Fixed, not forgotten</h3></div><span class="q-icon">${icon('wrench')}</span></div>
            <p>Streetlight out? Missed garbage? Report it with a photo and follow it from "open" to "resolved".</p>
            <div class="q-tags"><span>Roads</span><span>Lights</span><span>Water</span><span>Garbage</span></div>
          </article>
        </div>
      </section>

      <div class="ticker" aria-hidden="true"><div class="ticker-track">${[...ticker, ...ticker].map((t) => html`<span>${icon('sparkles')}${t}</span>`)}</div></div>

      <section class="site-sec" id="families">
        <div class="site-wrap about-grid pride">
          <div class="reveal-left">
            <span class="eyebrow">Made for families</span>
            <h2 class="sec-title">A place your children grow up <span class="hl">proud</span> to call home</h2>
            <p class="sec-text">Green avenues, a guarded gate, weekend football on the field and neighbours who know your name. Vigilance Homes is more than an address: it is a community that looks after its own, and keeps its books open for everyone to see.</p>
            <ul class="check-grid">
              ${[['shield-check', 'Gated & guarded 24/7'], ['trophy', 'Field games every weekend'], ['paw-print', 'Pet-friendly avenues'], ['chart-pie', 'Open, audited accounts'], ['users-round', 'Ten close-knit avenues'], ['sprout', 'Clean, green & lit at night']].map(([i, t]) => html`<li>${icon(i)}${t}</li>`)}
            </ul>
            <div class="row row-wrap" style="margin-top:26px"><a class="pill" href="/community">${icon('heart-handshake')}Community life</a><a class="pill pill-outline" href="/estate">The estate</a></div>
          </div>
          <div class="blobs reveal-right" aria-hidden="true">
            <figure class="blob b1"><img src="/assets/img/football.jpg" alt="" loading="lazy"></figure>
            <figure class="blob b2"><img src="/assets/img/golf.jpg" alt="" loading="lazy"></figure>
            <figure class="blob b3"><img src="/assets/img/cctv.jpg" alt="" loading="lazy"></figure>
            <span class="blob-badge bb1">${icon('trophy')}<b>Weekend league</b></span>
            <span class="blob-badge bb2">${icon('shield-check')}<b>Safe streets</b></span>
          </div>
        </div>
      </section>

      <section class="stats-band media-band">
        <div class="site-wrap">
          <div class="media-copy reveal"><span class="eyebrow eyebrow-gold">${icon('landmark')}Every shilling, accounted for</span><p>Levies go to security, garbage collection, streetlights, roads and the avenue's own projects, and every resident can open the estate and avenue reports from their phone.</p></div>
          <div class="stats-row">
            ${[['house', avenues.length, '', 'Avenues'], ['wallet', L.estate, '', 'KES estate levy / month'], ['shield-check', 24, '/7', 'Security cover'], ['chart-column', 14, '', 'Estate services']].map(([i, v, s, l], k) => html`
              <div class="stat-cell reveal" style="--d-delay:${k * 0.08}s"><span class="stat-ic">${icon(i)}</span><b data-count="${v}" data-suffix="${s}">0</b><span>${l}</span></div>`)}
          </div>
        </div>
      </section>

      <section class="site-sec tint" id="services">
        <div class="site-wrap">
          <div class="sec-head reveal"><span class="eyebrow">One system, the whole estate</span><h2>Everything Vigilance Homes Runs On</h2></div>
          <div class="svcx reveal-scale" data-show>
            <div class="show-stage" data-show-stage>
              <div class="show-blob" aria-hidden="true"></div>
              <span class="orb o1" aria-hidden="true"></span><span class="orb o2" aria-hidden="true"></span><span class="orb o3" aria-hidden="true"></span><span class="orb o4" aria-hidden="true"></span>
              <span class="show-obj" data-show-obj aria-hidden="true"></span>
              <div class="show-title" data-show-title></div>
            </div>
            <div class="show-side">
              <div class="show-head"><div><h3>Estate services</h3><small>Tap one to explore</small></div><img src="/assets/brand/mark-dark.png" alt="" width="54" height="54"></div>
              <div class="show-list" role="tablist" aria-label="Estate services">
                ${MODS.map((x, i) => html`<button class="show-row" role="tab" data-svc="${i}" style="--tone:${TONES[i]}"><span class="sr-ic">${icon(x.icon)}</span><b>${x.name}</b><small>${TAGS[x.key] || ''}</small><span class="sr-plus">${icon('plus')}</span><i class="sr-bar"></i></button>`)}
              </div>
            </div>
            <div class="show-bar">
              <span class="sb-dots">${MODS.map((_, i) => html`<i data-dot="${i}"></i>`)}</span>
              <span class="sb-sep"></span>
              <button class="sb-btn" data-show-prev aria-label="Previous service">${icon('arrow-left')}</button>
              <a class="sb-link" href="/estate">${icon('map')}<span>The estate</span></a>
              <button class="sb-go" data-show-next aria-label="Next service">${icon('arrow-right')}</button>
            </div>
          </div>
        </div>
      </section>

      <section class="site-sec gate-sec" id="gate" aria-label="The estate gate">
        <div class="gate-bleed">
          <figure class="gate-pic reveal-left"><img src="/assets/img/entrance.webp" alt="The Vigilance Homes gate on a sunny day" width="1448" height="1086" loading="lazy"></figure>
          <div class="gate-text reveal-right">
            <span class="eyebrow">${icon('door-open')}Welcome home</span>
            <h2>Serene <i>&amp;</i> Secure</h2>
            <p class="sec-text">Every visitor registered, every car logged, every guard on the roster. Come home to quiet streets.</p>
            <ul class="gate-list">${[['id-card', 'Visitors pre-registered'], ['cctv', 'CCTV at every entrance'], ['siren', 'Guards on call 24/7'], ['car', 'Vehicles logged in and out']].map(([i, t]) => html`<li>${icon(i)}${t}</li>`)}</ul>
            <div class="row row-wrap" style="margin-top:26px"><a class="pill pill-shine" href="/estate#security">${icon('shield-check')}How we keep you safe</a></div>
          </div>
        </div>
      </section>

      <section class="site-sec" id="serial">
        <div class="site-wrap serial-grid">
          <div class="pills reveal-left" aria-hidden="true">
            <figure class="tall t1"><img src="/assets/img/golf.jpg" alt="" loading="lazy"></figure>
            <figure class="tall t2"><img src="/assets/img/entrance.webp" alt="" loading="lazy"></figure>
            <figure class="tall t3"><img src="/assets/img/football.jpg" alt="" loading="lazy"></figure>
            <div class="avatars">${['JM', 'AW', 'KO', 'NM'].map((x, i) => html`<span style="--i:${i}">${x}</span>`)}<b>+ your neighbours</b></div>
          </div>
          <div class="reveal-right">
            <span class="eyebrow">No sign-up. No passwords.</span>
            <h2 class="sec-title">One serial number opens your home</h2>
            <p class="sec-text">When the estate registers your household, you receive a serial number. Sign in with it and your phone number, and everything is there: your statement, receipts, notices, your avenue group.</p>
            <div class="serial-demo" data-serial>
              <div class="sd-code"><span data-p="0">VHR</span><i>-</i><span data-p="1">03</span><i>-</i><span data-p="2">47</span><span data-p="3">JM</span><b class="sd-caret"></b></div>
              <div class="sd-keys">
                <span data-k="0"><b>VHR</b>Vigilance Homes Residency</span>
                <span data-k="1"><b>03</b>Your avenue number</span>
                <span data-k="2"><b>47</b>Last two digits of your phone</span>
                <span data-k="3"><b>JM</b>Your initials, e.g. Jane Mwangi</span>
              </div>
            </div>
            <p class="small muted" style="margin-top:14px">${icon('heart-handshake')} Family members and tenants apply at <a href="/apply">/apply</a>; your avenue admin confirms the relationship and issues their own number.</p>
            <div class="row row-wrap" style="margin-top:18px"><a class="pill" href="/signin">${icon('log-in')}Sign in with my serial</a><a class="pill pill-outline" href="/apply">${icon('user-plus')}Apply for access</a></div>
          </div>
        </div>
      </section>

      <section class="site-sec tint" id="portal">
        <div class="site-wrap">
          <div class="sec-head reveal"><span class="eyebrow">Inside the resident portal</span><h2>Pay, Chat, Done.</h2><p class="sec-text">Two of the things residents do most, shown live: paying the month's levies, and catching up with the avenue.</p></div>
          <div class="demo-rows">
           <div class="demo-row">
            <div class="phone reveal-left" data-pay>
              <div class="ph-notch"></div>
              <div class="ph-screen pd">
                <div class="ph-top"><img src="/assets/brand/mark-dark.png" alt=""><b>VHR · Levies</b></div>
                <div class="pd-stage">
                  <div class="pd-panel pd-home">
                    <div class="pay-card">
                      <small>December balance</small><b>${money(L.estate + L.avenue)}</b>
                      <div class="pay-lines"><span>Estate levy<em>${money(L.estate)}</em></span><span>Avenue levy<em>${money(L.avenue)}</em></span></div>
                      <button class="pay-btn pd-pay" tabindex="-1">${icon('wallet')}Pay</button>
                    </div>
                  </div>
                  <div class="pd-panel pd-levy">
                    <h5>Which levy are you paying?</h5>
                    <div class="pd-opt" data-opt="0">${icon('landmark')}<span><b>Estate levy</b><small>Owing ${money(L.estate)}</small></span><i></i></div>
                    <div class="pd-opt" data-opt="1">${icon('trees')}<span><b>Avenue levy</b><small>Owing ${money(L.avenue)}</small></span><i></i></div>
                    <div class="pd-opt">${icon('heart-handshake')}<span><b>Cabro fund</b><small>Special contribution</small></span><i></i></div>
                  </div>
                  <div class="pd-panel pd-form">
                    <h5>Payment 1 · Estate levy</h5>
                    <label>Amount paid (KES)</label><div class="pd-input" data-type-amt><span></span><em></em></div>
                    <label>Payment code</label><div class="pd-input mono" data-type-code><span></span><em></em></div>
                    <label>Screenshots <small>optional</small></label>
                    <div class="pd-shots"><span class="pd-shot" data-shot="0"></span><span class="pd-shot" data-shot="1"></span><span class="pd-shot add">${icon('image-plus')}</span></div>
                    <button class="pd-submit" tabindex="-1">${icon('send')}Submit for review</button>
                  </div>
                  <div class="pd-panel pd-sent">
                    <span class="pd-clock">${icon('hourglass')}</span>
                    <b>Sent for review</b><small>Finance checks your code against the estate bank statement.</small>
                    <div class="pd-check"><span data-scan>${icon('scan-line')}Scanning the statement…</span><span data-found>${icon('circle-check')}SKL4H7XQ2P found · ${money(L.estate)}</span></div>
                  </div>
                </div>
                <div class="paid" data-paid>
                  <svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg>
                  <b>Payment approved</b><span>Receipt VHR-RCP-00248</span><small>Estate levy · ${money(L.estate)} · Thank you!</small>
                  <div class="bk-confetti">${Array.from({ length: 14 }, (_, k) => html`<i style="--k:${k}"></i>`)}</div>
                </div>
              </div>
            </div>
            <div class="demo-copy reveal-right">
              <span class="demo-kicker">${icon('wallet')}Pay, prove, done</span>
              <h3>Clear your levies<br>before the kettle boils</h3>
              <p>Tap <b>Pay</b>, choose the levy, enter the amount and the payment code, and add screenshots if you like. Pay several levies at once. The treasurer's bank statement confirms it and your receipt lands in your portal.</p>
              <ul class="demo-points">${[['receipt', 'Receipts on approval'], ['image', 'Several screenshots'], ['scan-line', 'Checked against the bank']].map(([i, t]) => html`<li>${icon(i)}${t}</li>`)}</ul>
              <a class="pill pill-shine" href="${isResident() ? '/portal/payments?pay=1' : '/signin'}">${icon('wallet')}Pay my levies</a>
            </div>
           </div>
           <div class="demo-row flip">
            <div class="demo-copy reveal-left">
              <span class="demo-kicker">${icon('messages-square')}Your avenue, in your pocket</span>
              <h3>Your avenue group,<br>without the strangers</h3>
              <p>A private group for every avenue, plus one-to-one chats. Photos, voice notes and emoji, with only verified households inside.</p>
              <ul class="demo-points">${[['shield-check', 'Verified residents only'], ['megaphone', 'Admin notices for all'], ['paperclip', 'Photos and documents']].map(([i, t]) => html`<li>${icon(i)}${t}</li>`)}</ul>
              <a class="pill pill-shine" href="${isResident() ? '/portal/chat' : '/signin'}">${icon('message-circle')}Open my avenue chat</a>
            </div>
            <div class="phone reveal-right" data-chatdemo>
              <div class="ph-notch"></div>
              <div class="ph-screen chat-demo">
                <div class="ph-chathead"><span class="avatar wa-gav" style="--av:#01B4BA">${icon('users-round')}</span><div><b>Acacia Avenue</b><small data-cd-sub>Amina, Brian, Carol, You…</small></div></div>
                <div class="cd-log" data-cd-log></div>
                <div class="cd-bar"><span>${icon('smile')}</span><i>Type a message</i><span class="cd-mic">${icon('mic')}</span></div>
              </div>
            </div>
           </div>
          </div>
        </div>
      </section>

      <section class="site-sec tint feat-sec" id="features">
        <div class="site-wrap">
          <div class="feat-pill reveal-scale">
            ${[['wallet', 'Easy levies', 'Pay, then send the code'], ['receipt', 'Instant receipts', 'Download any time'], ['messages-square', 'Avenue groups', 'WhatsApp-style chat'], ['siren', 'Security alerts', 'SMS to every phone']].map(([i, t, s], k) => html`<div style="--i:${k}"><span>${icon(i)}</span><b>${t}</b><small>${s}</small></div>`)}
          </div>
        </div>
      </section>

      <section class="site-sec tint" id="avenues">
        <div class="site-wrap">
          <div class="sec-head reveal"><span class="eyebrow">Ten avenues · One family</span><h2>Find Your Avenue</h2><p class="sec-text">Each avenue has its own admin, its own group and its own levy for its own projects, and together they make the estate.</p></div>
          <div class="av-grid">${avenues.map((a, i) => html`
            <a class="av-card reveal" style="--d-delay:${(i % 5) * 0.06}s;--av:${a.color}" href="/estate#avenue-${a.id}">
              <span class="av-num">${String(a.number).padStart(2, '0')}</span>
              <span class="av-ic">${icon('trees')}</span>
              <h3>${a.name}</h3>
              <small>VHR-${String(a.number).padStart(2, '0')}-…</small>
              <span class="ic-more">Avenue page${icon('arrow-right')}</span>
            </a>`)}</div>
        </div>
      </section>

      ${notices.length ? html`<section class="site-sec tint" id="notices">
        <div class="site-wrap">
          <div class="sec-head reveal"><span class="eyebrow">Notice board</span><h2>What's Happening</h2></div>
          <div class="news-grid">${notices.slice(0, 3).map((n, i) => html`
            <a class="news-card reveal" style="--d-delay:${i * 0.08}s" href="/notices#${n.id}">
              <div class="news-body"><span class="news-meta">${fmtDate(n.createdAt)} · ${n.category || 'Notice'}</span><h3>${n.title}</h3><p>${String(n.body || '').slice(0, 160)}</p></div>
            </a>`)}</div>
          <div class="see-all reveal"><a class="pill pill-outline" href="/notices">${icon('megaphone')}All notices</a></div>
        </div>
      </section>` : ''}

      <section class="site-sec ${notices.length ? '' : 'tint'}" id="faq">
        <div class="site-wrap">
          <div class="sec-head reveal"><span class="eyebrow">Questions</span><h2>Residents Ask</h2></div>
          ${faqList(faqs)}
        </div>
      </section>

      ${ctaBand()}`;
  });

  const { root, on, reduced } = page;
  const swap = (node) => { node.classList.remove('swap'); void node.offsetWidth; node.classList.add('swap'); };
  const timers = [];


  // Services showcase: a living card (morphing blob, floating glossy shapes, the service title)
  // beside a list of services. Cycles every 5.5 seconds, pauses while hovered, or pick one.
  const stage = $('[data-show-stage]', root);
  const showEl = $('[data-show]', root);
  let svc = -1; let svcTimer = 0; let hold = false;
  const showService = (i) => {
    if (!MODS.length) return;
    const dir = i > svc ? 1 : -1;
    svc = (i + MODS.length) % MODS.length; const x = MODS[svc];
    stage.style.setProperty('--tone', TONES[svc]);
    stage.dataset.pose = String(svc % 3);
    stage.style.setProperty('--dir', dir);
    $$('[data-svc]', root).forEach((b) => { const on = Number(b.dataset.svc) === svc; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    $$('[data-dot]', root).forEach((d) => d.classList.toggle('on', Number(d.dataset.dot) === svc));
    const obj = $('[data-show-obj]', root); swap(obj); mount(obj, icon(x.icon));
    const title = $('[data-show-title]', root); swap(title);
    const [first, ...rest] = x.name.split(' ');
    mount(title, html`<small>${String(svc + 1).padStart(2, '0')} / ${String(MODS.length).padStart(2, '0')}</small><h3>${first}${rest.length ? html`<br>${rest.join(' ')}` : ''}</h3><p>${x.text}</p><a class="show-cta" href="${isResident() ? '/portal' : '/signin'}">Open the portal ${icon('arrow-right')}</a>`);
  };
  const cycle = () => { clearInterval(svcTimer); if (!reduced) svcTimer = setInterval(() => { if (!hold) showService(svc + 1); }, 5500); };
  showService(0); cycle();
  timers.push(() => clearInterval(svcTimer));
  if (showEl) { on(showEl, 'pointerenter', () => { hold = true; showEl.classList.add('hold'); }); on(showEl, 'pointerleave', () => { hold = false; showEl.classList.remove('hold'); }); }
  on(root, 'click', (e) => {
    const row = e.target.closest('[data-svc]'); if (row) { showService(Number(row.dataset.svc)); cycle(); return; }
    if (e.target.closest('[data-show-next]')) { showService(svc + 1); cycle(); }
    if (e.target.closest('[data-show-prev]')) { showService(svc - 1); cycle(); }
  });

  timers.push(serialDemo($('[data-serial]', root), reduced));
  timers.push(payDemo($('[data-pay]', root), reduced));
  timers.push(chatDemo($('[data-chatdemo]', root), reduced));

  return () => { timers.forEach((off) => off?.()); page.cleanup(); };
}

// Runs `fn(token)` in a loop only while `node` is on screen.
function whileVisible(node, fn, reduced, still) {
  if (!node) return () => {};
  if (reduced) { still?.(); return () => {}; }
  let token = 0; let playing = false;
  const loop = async () => { const t = ++token; try { while (t === token) await fn(t, () => t === token); } catch (e) { if (e.message !== 'stop') console.error(e); } };
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !playing) { playing = true; loop(); }
    if (!e.isIntersecting && playing) { playing = false; token++; }
  }, { threshold: 0.3 });
  io.observe(node);
  return () => { token++; io.disconnect(); };
}
const sleep = (ms, alive) => new Promise((res, rej) => setTimeout(() => (alive() ? res() : rej(new Error('stop'))), ms));

/** The serial number explains itself: each part lights up with its meaning. */
function serialDemo(root, reduced) {
  const parts = $$('[data-p]', root); const keys = $$('[data-k]', root);
  const light = (i) => { parts.forEach((p, k) => p.classList.toggle('on', k === i)); keys.forEach((p, k) => p.classList.toggle('on', k === i)); };
  return whileVisible(root, async (t, alive) => {
    parts.forEach((p) => { p.classList.remove('typed'); }); light(-1);
    for (const p of parts) { await sleep(260, alive); p.classList.add('typed'); }
    for (let i = 0; i < 4; i++) { await sleep(900, alive); light(i); }
    await sleep(1600, alive); light(-1); await sleep(600, alive);
  }, reduced, () => parts.forEach((p) => p.classList.add('typed')));
}

/** Phone demo: balance → Pay → choose the levy → amount + code typed → screenshots → sent for review →
 *  the statement is scanned → approved, with confetti. */
function payDemo(root, reduced) {
  const q = (sel) => $(sel, root);
  const stage = q('.pd-stage');
  const show = (name) => stage.dataset.on = name;
  const type = async (box, text, alive, ms = 85) => { const s = $('span', box); s.textContent = ''; box.classList.add('focus'); for (const ch of text) { s.textContent += ch; await sleep(ms, alive); } box.classList.remove('focus'); };
  const reset = () => {
    root.classList.remove('paid-on'); show('home');
    $$('.pd-opt', root).forEach((o) => o.classList.remove('on', 'press'));
    $$('[data-shot]', root).forEach((o) => o.classList.remove('in'));
    $$('[data-type-amt] span, [data-type-code] span', root).forEach((x) => { x.textContent = ''; });
    $$('.pd-pay, .pd-submit', root).forEach((b) => b.classList.remove('press'));
    q('.pd-sent').classList.remove('found');
  };
  return whileVisible(root, async (t, alive) => {
    reset(); await sleep(1300, alive);
    q('.pd-pay').classList.add('press'); await sleep(380, alive);
    show('levy'); await sleep(900, alive);
    const opt = q('[data-opt="0"]'); opt.classList.add('press'); await sleep(260, alive); opt.classList.add('on'); await sleep(600, alive);
    show('form'); await sleep(650, alive);
    await type(q('[data-type-amt]'), '1,000', alive, 120);
    await sleep(250, alive);
    await type(q('[data-type-code]'), 'SKL4H7XQ2P', alive, 80);
    await sleep(350, alive);
    for (const sh of $$('[data-shot]', root)) { sh.classList.add('in'); await sleep(420, alive); }
    await sleep(400, alive);
    q('.pd-submit').classList.add('press'); await sleep(420, alive);
    show('sent'); await sleep(1500, alive);
    q('.pd-sent').classList.add('found'); await sleep(1300, alive);
    root.classList.add('paid-on');
    await sleep(3600, alive);
  }, reduced, () => root.classList.add('paid-on'));
}

/** Phone demo: avenue group messages arrive one by one, with "typing…". */
const CHAT = [
  { who: 'Amina · House 12', c: '#019CA2', t: 'Morning neighbours ☀️ The garbage truck is at the gate now!' },
  { who: 'Brian · House 4', c: '#C2410C', t: 'Thanks Amina 🙏 Running out with the bins 🏃‍♂️' },
  { me: true, t: 'Football on the field at 4pm Saturday ⚽ Kids welcome!' },
  { who: 'Carol · House 7', c: '#7C3AED', t: '🎤 Voice note · 0:12', voice: true },
  { who: 'Avenue admin', c: '#B45309', t: 'Reminder: November levies are due on the 10th. Pay from the portal 💳', admin: true },
  { who: 'Brian · House 4', c: '#C2410C', t: '👍👍 Paid already!' },
];
function chatDemo(root, reduced) {
  const log = $('[data-cd-log]', root); const sub = $('[data-cd-sub]', root);
  const add = (m) => {
    const n = document.createElement('div');
    n.className = `cd-msg ${m.me ? 'out' : 'in'}`;
    mount(n, html`<div class="cd-b">${m.me ? '' : html`<b style="color:${m.c}">${m.who}${m.admin ? html` <i class="wa-badge">Admin</i>` : ''}</b>`}${m.voice ? html`<span class="cd-voice">${icon('play')}<i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><small>0:12</small></span>` : html`<span>${m.t}</span>`}<em>${m.me ? html`09:4${CHAT.indexOf(m)} <span class="wa-ticks read">${icon('check-check')}</span>` : `09:4${CHAT.indexOf(m)}`}</em></div>`);
    log.append(n);
    while (log.children.length > 5) log.firstElementChild.remove();
  };
  return whileVisible(root, async (t, alive) => {
    log.innerHTML = '';
    for (const m of CHAT) {
      if (!m.me) { sub.textContent = `${m.who.split(' ')[0]} is ${m.voice ? 'recording audio' : 'typing'}…`; sub.classList.add('typing'); await sleep(1100, alive); }
      sub.textContent = 'Amina, Brian, Carol, You…'; sub.classList.remove('typing');
      add(m); await sleep(m.me ? 1500 : 1300, alive);
    }
    await sleep(2500, alive);
  }, reduced, () => CHAT.slice(-4).forEach(add));
}
