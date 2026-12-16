// "Ask VHR": the floating website assistant (bottom-left), ported from Pamela's site. Answers come from
// Claude through the Worker (/api/assistant) with the estate's live content; if that is unreachable, the
// built-in answer engine replies instantly. Visitors can close the panel, or hide the launcher
// entirely for the visit if it is in the way (it comes back from "Chat with us" in the footer).
import { html, mount, $ } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { answer, SUGGESTIONS, useEstate } from './assistant-brain.js';
import { safeUrl, content } from '../services/content.js';

content().then((c) => useEstate(c.estate)).catch(() => {}); // live email and phones in the answers
import { available } from '../services/firebase.js';

const KEY = 'vhr.bot';
const store = {
  get() { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; } },
  set(v) { try { sessionStorage.setItem(KEY, JSON.stringify({ ...store.get(), ...v })); } catch { /* private mode */ } },
};

// Safe formatting: escape everything, then allow **bold**, [label](/path or https) links, and "- " bullets.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function format(text) {
  const inline = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, url) => { const u = safeUrl(url) || (/^mailto:[^\s"']+$/.test(url) ? url : ''); return u ? `<a href="${u}"${u.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${label}</a>` : label; });
  const out = []; let list = [];
  const flush = () => { if (list.length) out.push(`<ul>${list.map((l) => `<li>${inline(l)}</li>`).join('')}</ul>`); list = []; };
  String(text).split('\n').forEach((line) => {
    const t = line.trim();
    if (/^[-•*]\s+/.test(t)) list.push(t.replace(/^[-•*]\s+/, ''));
    else { flush(); if (t) out.push(`<p>${inline(t)}</p>`); }
  });
  flush();
  return out.join('');
}

let bot = null;

export function mountBot(c) {
  if (bot && document.body.contains(bot.el)) { bot.show(); return bot; }
  const state = store.get();
  const history = Array.isArray(state.history) ? state.history.slice(-20) : [];
  const el = document.createElement('div');
  el.className = `bot ${state.hidden ? 'hidden' : ''}`;
  el.setAttribute('aria-live', 'polite');
  mount(el, html`
    <div class="bot-panel" role="dialog" aria-label="Ask VHR">
      <div class="bot-head">
        <span class="bot-logo"><img src="/assets/brand/mark.png" alt=""></span>
        <div><b>Ask VHR</b><span><i></i>Estate assistant · replies instantly</span></div>
        <button class="icon-btn" data-bot="reset" title="New conversation" aria-label="New conversation">${icon('rotate-ccw')}</button>
        <button class="icon-btn" data-bot="close" title="Close" aria-label="Close chat">${icon('x')}</button>
      </div>
      <div class="bot-log" data-log></div>
      <div class="bot-suggest" data-suggest>${SUGGESTIONS.map((s) => html`<button class="bot-chip" data-ask="${s}">${s}</button>`)}</div>
      <form class="bot-form" data-form>
        <input class="bot-input" name="q" maxlength="500" autocomplete="off" placeholder="Ask about levies, serials, visitors…" aria-label="Your question">
        <button class="bot-send" type="submit" aria-label="Send">${icon('send')}</button>
      </form>
      <div class="bot-foot">AI assistant · the estate office replies within one working day</div>
    </div>
    <div class="bot-launch">
      <button class="bot-fab" data-bot="toggle" aria-expanded="false" aria-label="Open chat">
        <span class="bot-fab-ic">${icon('message-circle')}</span><span class="bot-fab-x">${icon('x')}</span><span class="bot-fab-label">Ask VHR</span>
      </button>
      <button class="bot-hide" data-bot="hide" title="Hide the assistant" aria-label="Hide the assistant">${icon('x')}</button>
    </div>`);
  document.body.append(el);
  const log = $('[data-log]', el); const form = $('[data-form]', el); const input = form.q;

  const bubble = (role, content, actions = []) => {
    const m = document.createElement('div');
    m.className = `bot-msg ${role === 'user' ? 'me' : ''}`;
    m.innerHTML = role === 'user' ? `<p>${esc(content)}</p>` : `<div class="bot-text">${format(content)}</div>${actions.length ? `<div class="bot-actions">${actions.map(([l, h], i) => `<a class="bot-action ${i === 0 ? 'primary' : ''}" href="${esc(h)}"${/^(https?:|mailto:)/.test(h) ? ' target="_blank" rel="noopener"' : ''}>${esc(l)}</a>`).join('')}</div>` : ''}`;
    log.append(m);
    log.scrollTop = log.scrollHeight;
    return m;
  };
  const greet = () => bubble('assistant', `Karibu! I'm the **${c.estate.name}** assistant. Ask me about signing in with your serial number, paying levies by M-Pesa, your avenue group, visitors, security or living at the estate.`, [['Resident sign-in', '/signin'], ['The estate', '/estate']]);
  const restore = () => { log.innerHTML = ''; greet(); history.forEach((h) => bubble(h.role, h.content)); };
  restore();

  const setOpen = (open) => {
    el.classList.toggle('open', open);
    $('[data-bot="toggle"]', el).setAttribute('aria-expanded', String(open));
    store.set({ open });
    if (open) setTimeout(() => input.focus(), 250);
  };
  const ask = async (q) => {
    q = q.trim();
    if (!q) return;
    $('[data-suggest]', el).hidden = true;
    bubble('user', q);
    history.push({ role: 'user', content: q });
    const typing = document.createElement('div');
    typing.className = 'bot-msg typing'; typing.innerHTML = '<span class="bb-dots"><i></i><i></i><i></i></span>';
    log.append(typing); log.scrollTop = log.scrollHeight;
    let reply = ''; let actions = [];
    try {
      if (!available) throw new Error('offline');
      const res = await fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: history.slice(-12) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reply) throw new Error(data.error || 'unavailable');
      reply = data.reply;
      if (data.source === 'built-in') actions = answer(q).actions;
    } catch {
      const a = answer(q); reply = a.text; actions = a.actions;
    }
    typing.remove();
    bubble('assistant', reply, actions);
    history.push({ role: 'assistant', content: reply });
    store.set({ history: history.slice(-20) });
  };

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bot]');
    const chip = e.target.closest('[data-ask]');
    if (chip) { ask(chip.dataset.ask); return; }
    if (e.target.closest('.bot-action, .bot-text a') && !e.target.closest('[target]')) setOpen(false);
    if (!b) return;
    const act = b.dataset.bot;
    if (act === 'toggle') setOpen(!el.classList.contains('open'));
    if (act === 'close') setOpen(false);
    if (act === 'hide') { setOpen(false); el.classList.add('hidden'); store.set({ hidden: true }); }
    if (act === 'reset') { history.length = 0; store.set({ history: [] }); $('[data-suggest]', el).hidden = false; restore(); }
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value; input.value = ''; ask(q); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el.classList.contains('open')) setOpen(false); });
  // "Chat with us" links anywhere on the site bring the assistant back and open it.
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-open-chat]')) return;
    e.preventDefault(); el.classList.remove('hidden'); store.set({ hidden: false }); setOpen(true);
  });

  requestAnimationFrame(() => el.classList.add('ready'));
  if (state.open && !state.hidden && innerWidth > 640) setOpen(true);
  bot = {
    el,
    show() { if (!store.get().hidden) el.classList.remove('hidden'); el.style.display = ''; },
    hideForPage() { el.style.display = 'none'; },
  };
  return bot;
}

/** Hides the assistant on pages where it does not belong (admin, portal, sign-in). */
export function hideBot() { bot?.hideForPage(); }
