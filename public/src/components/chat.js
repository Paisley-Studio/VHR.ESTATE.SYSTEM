// The avenue chat, built to feel like WhatsApp: chat list (search, unread filter, groups and private
// chats), live conversation with bubbles, ticks and read receipts, typing / recording indicators,
// replies (also by swiping a bubble), reactions, edit and delete-for-everyone, *bold* _italic_ ~strike~
// formatting, emoji picker with search and recents, photos / videos / documents with a caption sheet
// (pick, paste or drag & drop), camera, voice notes with a waveform player, group info with members
// and shared media, "online" / "last seen", a new-chat contact picker and a soft sound for new messages.
import { html, raw, mount, esc, $, $$ } from '../core/dom.js';
import { icon, avatar } from './ui.js';
import { toast, toastError } from './toast.js';
import { session, isEstateStaff, isResident } from '../core/session.js';
import { initials, fmtDate, hhmm, toDate } from '../core/format.js';
import { navigate } from '../core/router.js';
import * as db from '../services/db.js';
import { uploadFile, pickFiles, fileSize } from '../services/files.js';
import { CATEGORIES, QUICK, searchEmoji, recent, remember, onlyEmoji } from './emoji.js';
import { AVENUES } from '../config/estate.js';
import {
  watchChats, watchMyReads, isUnread, unreadCount, watchMessages, watchReads, watchTyping, markRead, setTyping,
  sendMessage, react, deleteMessage, editMessage, openDirect, millisOf,
} from './chat-data.js';

const NAME_COLORS = ['#1F8A70', '#C2410C', '#7C3AED', '#0369A1', '#B45309', '#BE185D', '#4D7C0F', '#0F766E', '#9333EA', '#A16207'];
const colorFor = (uid = '') => NAME_COLORS[[...uid].reduce((s, c) => s + c.charCodeAt(0), 0) % NAME_COLORS.length];
const avColor = (id) => AVENUES.find((a) => a.id === id)?.color || '#01406D';
const avName = (id) => (id === 'all' ? 'Vigilance Homes Residency' : AVENUES.find((a) => a.id === id)?.name || id);
const ONLINE_MS = 150_000;

/** WhatsApp text formatting on escaped text: links, *bold*, _italic_, ~strike~, ```mono```. */
function fmtText(t) {
  let s = esc(t);
  s = s.replace(/```([\s\S]+?)```/g, '<code>$1</code>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?]|$)/g, '$1<b>$2</b>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?]|$)/g, '$1<i>$2</i>')
    .replace(/(^|[\s(])~([^~\n]+)~(?=[\s).,!?]|$)/g, '$1<s>$2</s>')
    .replace(/\b(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\n/g, '<br>');
  return raw(s);
}

function dayLabel(ms) {
  const d = new Date(ms); const now = new Date();
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff < 7) return d.toLocaleDateString('en-KE', { weekday: 'long' });
  return fmtDate(d);
}
const listTime = (ms) => {
  if (!ms) return '';
  const l = dayLabel(ms);
  return l === 'Today' ? hhmm(new Date(ms)) : l === 'Yesterday' ? l : l.length > 9 ? new Date(ms).toLocaleDateString('en-KE', { day: 'numeric', month: 'numeric', year: '2-digit' }) : l;
};
const lastSeen = (p) => {
  const ms = millisOf(p?.lastSeen);
  if (!ms) return '';
  if (Date.now() - ms < ONLINE_MS) return 'online';
  const l = dayLabel(ms);
  return `last seen ${l === 'Today' ? 'today' : l === 'Yesterday' ? 'yesterday' : l} at ${hhmm(new Date(ms))}`;
};
const fmtDur = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const bars = (seed, n = 34) => { let x = [...String(seed)].reduce((a, c) => a + c.charCodeAt(0), 7); return Array.from({ length: n }, () => { x = (x * 9301 + 49297) % 233280; return 22 + Math.round((x / 233280) * 78); }); };

// Soft two-note "pop" for incoming messages (no audio file needed).
let actx = null;
function ding() {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    [[880, 0], [1320, 0.09]].forEach(([f, t]) => {
      const o = actx.createOscillator(); const g = actx.createGain();
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(actx.destination);
      const at = actx.currentTime + t; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.12, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      o.start(at); o.stop(at + 0.25);
    });
  } catch { /* no audio */ }
}

export function mountChat(el, { cid: initial = '', base = '/portal/chat' } = {}) {
  const st = {
    chats: [], reads: {}, counts: {}, profiles: {}, filter: 'all', q: '', cid: '', chat: null, msgs: [], limit: 60,
    otherReads: [], typing: [], reply: null, editing: null, infoOpen: false, searching: '', seenLast: {}, booted: false,
  };
  const subs = []; let paneSubs = [];
  const offPane = () => { paneSubs.forEach((o) => o()); paneSubs = []; };

  mount(el, html`
    <div class="wa">
      <aside class="wa-list">
        <header class="wa-lhead">
          <div class="wa-me">${avatar(session.name, '', session.profile?.photo || '')}<div><b>Chats</b><small>${isResident() ? avName(session.avenue) : 'Estate console'}</small></div></div>
          <div class="row"><button class="icon-btn" data-a="new" title="New chat" aria-label="New chat">${icon('message-circle')}</button></div>
        </header>
        <label class="wa-search">${icon('search')}<input data-q placeholder="Search or start a new chat" autocomplete="off"></label>
        <div class="wa-filters">${[['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups'], ['direct', 'Private']].map(([k, l]) => html`<button data-f="${k}" class="${k === 'all' ? 'on' : ''}">${l}</button>`)}</div>
        <div class="wa-chats" data-chats><div class="loading"><div class="spinner"></div></div></div>
        <p class="wa-lock">${icon('lock')}Only verified residents of each avenue can read its group.</p>
      </aside>
      <section class="wa-pane" data-pane></section>
      <aside class="wa-info" data-info></aside>
    </div>`);
  const root = $('.wa', el);
  const list = $('[data-chats]', root);
  const pane = $('[data-pane]', root);
  const info = $('[data-info]', root);

  // ── Who's who (photos, houses, presence) ──────────────────────────────────
  const watchProfiles = (opts) => db.watch('profiles', opts, (rows) => { rows.forEach((p) => { st.profiles[p.id] = p; }); drawList(); refreshHead(); }, () => {});
  if (isEstateStaff()) subs.push(watchProfiles({ limit: 1500 }));
  else {
    subs.push(watchProfiles({ where: [['avenue', '==', session.avenue || '-']] }));
    subs.push(watchProfiles({ where: [['official', '==', true]] }));
  }
  const prof = (uid) => st.profiles[uid] || null;
  const avenueMembers = (av) => Object.values(st.profiles).filter((p) => p.active !== false && (av === 'all' ? p.role === 'resident' || p.official : p.avenue === av));

  // ── Chat list ─────────────────────────────────────────────────────────────
  const chatTitle = (c) => {
    if (!c) return '';
    if (c.type === 'group') return c.name || avName(c.avenue);
    const other = (c.members || []).find((m) => m !== session.uid);
    return prof(other)?.name || c.names?.[other] || 'Neighbour';
  };
  const chatPhoto = (c) => {
    if (c.type === 'group') return html`<span class="avatar wa-gav" style="--av:${avColor(c.avenue)}">${c.avenue === 'all' ? html`<img src="/assets/brand/mark.png" alt="">` : icon('users-round')}</span>`;
    const other = (c.members || []).find((m) => m !== session.uid);
    const p = prof(other);
    return html`<span class="wa-avwrap">${avatar(chatTitle(c), '', p?.photo || '')}${Date.now() - millisOf(p?.lastSeen) < ONLINE_MS ? html`<i class="wa-online"></i>` : ''}</span>`;
  };
  const ticks = (state) => html`<span class="wa-ticks ${state}">${state === 'pending' ? icon('clock') : icon(state === 'sent' ? 'check' : 'check-check')}</span>`;

  function drawList() {
    const q = st.q.toLowerCase();
    let rows = st.chats.filter((c) => {
      if (st.filter === 'unread' && !isUnread(c, st.reads)) return false;
      if (st.filter === 'groups' && c.type !== 'group') return false;
      if (st.filter === 'direct' && c.type !== 'direct') return false;
      return !q || chatTitle(c).toLowerCase().includes(q) || (c.lastMessage?.text || '').toLowerCase().includes(q);
    });
    // Groups you belong to stay on top until they have activity, like pinned chats.
    rows = rows.sort((a, b) => (millisOf(b.lastAt) || (b.type === 'group' ? 1 : 0)) - (millisOf(a.lastAt) || (a.type === 'group' ? 1 : 0)));
    const people = q ? Object.values(st.profiles).filter((p) => p.id !== session.uid && p.name?.toLowerCase().includes(q) && !st.chats.some((c) => c.type === 'direct' && c.members?.includes(p.id))).slice(0, 8) : [];
    mount(list, html`
      ${rows.map((c) => {
        const unread = isUnread(c, st.reads); const n = st.counts[c.id] || (unread ? 1 : 0);
        const lm = c.lastMessage; const mine = lm?.from === session.uid;
        return html`<button class="wa-row ${c.id === st.cid ? 'on' : ''} ${unread ? 'unread' : ''}" data-open="${c.id}">
          ${chatPhoto(c)}
          <span class="wa-rmain">
            <span class="wa-rtop"><b class="truncate">${chatTitle(c)}</b><small>${listTime(millisOf(c.lastAt))}</small></span>
            <span class="wa-rbot"><span class="truncate">${mine ? ticks('sent') : ''}${c.type === 'group' && lm && !mine ? html`<em>${(lm.name || '').split(' ')[0]}: </em>` : ''}${lm?.text || (c.type === 'group' ? 'Say hello to your neighbours 👋' : 'Tap to chat')}</span>${unread ? html`<i class="wa-count">${n > 99 ? '99+' : n}</i>` : ''}</span>
          </span>
        </button>`;
      })}
      ${people.length ? html`<div class="wa-sub">Neighbours</div>${people.map((p) => html`<button class="wa-row" data-dm="${p.id}">${avatar(p.name, '', p.photo || '')}<span class="wa-rmain"><span class="wa-rtop"><b>${p.name}</b></span><span class="wa-rbot"><span class="truncate">${p.house ? `House ${p.house} · ` : ''}${p.about || avName(p.avenue)}</span></span></span></button>`)}` : ''}
      ${!rows.length && !people.length ? html`<div class="wa-none">${icon('messages-square')}<p>${st.q ? 'No chats or neighbours match.' : st.filter === 'unread' ? 'You are all caught up.' : 'No chats yet.'}</p></div>` : ''}`);
  }

  subs.push(watchChats((rows) => {
    // A soft sound when someone else's message lands anywhere except the chat you are reading.
    rows.forEach((c) => {
      const at = millisOf(c.lastAt);
      if (st.booted && at > (st.seenLast[c.id] || 0) && c.lastMessage?.from && c.lastMessage.from !== session.uid && (c.id !== st.cid || document.hidden)) ding();
      st.seenLast[c.id] = at;
    });
    st.booted = true;
    st.chats = rows; drawList();
    if (!st.cid && initial && rows.some((c) => c.id === initial)) open(initial, false);
    else if (st.cid) { st.chat = rows.find((c) => c.id === st.cid) || st.chat; refreshHead(); }
    else if (!initial && !st.cid && matchMedia('(min-width: 900px)').matches && rows.length) open(rows.find((c) => c.type === 'group' && c.avenue !== 'all')?.id || rows[0].id, false);
    countUnread();
  }, (e) => mount(list, html`<div class="wa-none">${icon('triangle-alert')}<p>Chats could not load: ${e.message}</p></div>`)));
  subs.push(watchMyReads((r) => { st.reads = r; drawList(); countUnread(); }));

  let counting = 0;
  function countUnread() {
    clearTimeout(counting);
    counting = setTimeout(async () => {
      for (const c of st.chats.filter((x) => isUnread(x, st.reads) && x.id !== st.cid)) st.counts[c.id] = await unreadCount(c.id, st.reads[c.id]);
      drawList();
    }, 300);
  }

  // ── Conversation pane ─────────────────────────────────────────────────────
  function emptyPane() {
    mount(pane, html`<div class="wa-welcome">
      <div class="wa-wart"><img src="/assets/brand/mark.png" alt=""><span>${icon('messages-square')}</span></div>
      <h2>VHR Avenue Chat</h2>
      <p>Talk to your neighbours in your avenue group, or privately one-to-one. Share photos, documents and voice notes, all inside the estate.</p>
      <p class="wa-lock">${icon('lock')}Private to verified residents and estate officials.</p>
    </div>`);
  }

  function open(cid, push = true) {
    if (st.cid === cid && pane.querySelector('.wa-head')) return;
    offPane();
    st.cid = cid; st.chat = st.chats.find((c) => c.id === cid) || null; st.msgs = []; st.limit = 60; st.reply = null; st.editing = null; st.searching = ''; st.counts[cid] = 0;
    root.classList.add('show-thread');
    if (push) history.replaceState({}, '', `${base}/${cid}`);
    drawList();
    mount(pane, html`
      <header class="wa-head">
        <button class="icon-btn wa-back" data-a="back" aria-label="Back to chats">${icon('arrow-left')}</button>
        <button class="wa-who" data-a="info"><span data-hav></span><span class="wa-title"><b data-htitle></b><small data-hsub></small></span></button>
        <span class="grow"></span>
        <button class="icon-btn" data-a="search" title="Search" aria-label="Search messages">${icon('search')}</button>
        <button class="icon-btn" data-a="info" title="Info" aria-label="Chat info">${icon('ellipsis-vertical')}</button>
      </header>
      <div class="wa-find" data-find hidden><input placeholder="Search messages…" data-findq><button class="icon-btn" data-a="search">${icon('x')}</button></div>
      <div class="wa-log" data-log><div class="wa-inner" data-inner><div class="loading"><div class="spinner"></div></div></div></div>
      <button class="wa-down" data-a="down" hidden aria-label="Latest messages">${icon('chevron-down')}<b data-downn></b></button>
      <div class="wa-drop" data-dropzone>${icon('upload')}<b>Drop to send</b></div>
      <div class="wa-reply" data-reply hidden></div>
      <footer class="wa-compose" data-compose>
        <div class="wa-emoji" data-emoji hidden></div>
        <div class="wa-attach" data-attach hidden>
          ${[['doc', 'file-text', 'Document', '#7F66FF'], ['media', 'image', 'Photos & videos', '#007BFC'], ['camera', 'camera', 'Camera', '#FF2E74'], ['rec', 'mic', 'Voice note', '#02A698']].map(([k, ic, l, c]) => html`<button data-attach-k="${k}"><span style="background:${c}">${icon(ic)}</span>${l}</button>`)}
        </div>
        <div class="wa-bar" data-bar>
          <button class="icon-btn" data-a="emoji" aria-label="Emoji">${icon('smile')}</button>
          <button class="icon-btn" data-a="attach" aria-label="Attach">${icon('paperclip')}</button>
          <textarea data-input rows="1" placeholder="Type a message" maxlength="4000" aria-label="Message"></textarea>
          <button class="wa-send" data-a="send" aria-label="Send">${icon('mic')}</button>
        </div>
        <div class="wa-rec" data-recbar hidden>
          <button class="icon-btn" data-a="rec-cancel" aria-label="Cancel recording">${icon('trash-2')}</button>
          <span class="wa-recdot"></span><b data-rectime>0:00</b><span class="wa-recwave">${Array.from({ length: 28 }, (_, i) => html`<i style="--i:${i}"></i>`)}</span>
          <button class="wa-send on" data-a="rec-send" aria-label="Send voice note">${icon('send')}</button>
        </div>
      </footer>`);
    refreshHead();
    bindPane();
    subscribe();
    if (st.infoOpen) drawInfo();
  }

  function subscribe() {
    const cid = st.cid;
    paneSubs.forEach((o) => o()); paneSubs = [];
    paneSubs.push(watchMessages(cid, st.limit, (rows) => { if (cid !== st.cid) return; st.msgs = rows; drawLog(); if (!document.hidden) markRead(cid); }, (e) => mount($('[data-inner]', pane), html`<div class="wa-none">${icon('triangle-alert')}<p>${e.code === 'permission-denied' ? 'You are not a member of this chat.' : e.message}</p></div>`)));
    paneSubs.push(watchReads(cid, (r) => { st.otherReads = r.filter((x) => x.uid !== session.uid); drawLog(true); }));
    paneSubs.push(watchTyping(cid, (t) => { st.typing = t.filter((x) => x.uid !== session.uid); refreshHead(); }));
    const tick = setInterval(refreshHead, 4000); paneSubs.push(() => clearInterval(tick));
    const vis = () => { if (!document.hidden && st.cid) markRead(st.cid); };
    document.addEventListener('visibilitychange', vis); paneSubs.push(() => document.removeEventListener('visibilitychange', vis));
    markRead(cid);
  }

  function refreshHead() {
    const c = st.chat; if (!c || !pane.querySelector('[data-htitle]')) return;
    $('[data-htitle]', pane).textContent = chatTitle(c);
    mount($('[data-hav]', pane), chatPhoto(c));
    const now = Date.now();
    const active = st.typing.filter((t) => t.state && now - millisOf(t.at) < 7000);
    let sub = '';
    if (active.length) sub = c.type === 'group' ? `${active.map((t) => t.name).slice(0, 2).join(', ')} ${active.length > 1 ? 'are' : 'is'} ${active[0].state === 'recording' ? 'recording audio' : 'typing'}…` : (active[0].state === 'recording' ? 'recording audio…' : 'typing…');
    else if (c.type === 'group') { const m = avenueMembers(c.avenue); sub = m.length ? m.map((p) => (p.id === session.uid ? 'You' : p.name.split(' ')[0])).slice(0, 12).join(', ') : 'Tap here for group info'; }
    else sub = lastSeen(prof((c.members || []).find((m) => m !== session.uid))) || 'tap here for contact info';
    const s = $('[data-hsub]', pane); s.textContent = sub; s.classList.toggle('typing', Boolean(active.length));
  }

  // ── Messages ──────────────────────────────────────────────────────────────
  function tickState(m) {
    if (m.pending) return 'pending';
    const at = millisOf(m.at);
    const readers = st.otherReads.filter((r) => r.at >= at).length;
    if (st.chat?.type === 'direct') return readers ? 'read' : 'delivered';
    const others = Math.max(1, avenueMembers(st.chat?.avenue).filter((p) => p.id !== session.uid).length);
    return readers >= others ? 'read' : readers ? 'delivered' : 'sent';
  }

  function bodyOf(m) {
    if (m.deleted) return html`<span class="wa-deleted">${icon('circle-x')}${m.from === session.uid ? 'You deleted this message' : 'This message was deleted'}</span>`;
    const f = m.file;
    const media = !f ? '' : m.kind === 'image' ? html`<button class="wa-img" data-zoom="${f.url}"><img src="${f.url}" alt="${f.name || 'Photo'}" loading="lazy"></button>`
      : m.kind === 'video' ? html`<video class="wa-vid" src="${f.url}" controls preload="metadata" playsinline></video>`
        : m.kind === 'audio' ? html`<div class="wa-voice" data-voice="${f.url}" data-dur="${f.duration || 0}">
            <span class="wa-vav">${avatar(m.name, '', m.photo || prof(m.from)?.photo || '')}<i>${icon('mic')}</i></span>
            <button class="wa-play" data-a="play" aria-label="Play voice note">${icon('play')}</button>
            <span class="wa-wave" data-wave>${bars(m.id).map((h) => html`<i style="height:${h}%"></i>`)}</span>
            <small data-vtime>${fmtDur(f.duration)}</small></div>`
          : html`<a class="wa-doc" href="${f.url}" target="_blank" rel="noopener" download="${f.name || 'file'}"><span class="wa-docic">${icon(/pdf/.test(f.type) ? 'file-text' : /sheet|excel/.test(f.type) ? 'file-spreadsheet' : 'file')}</span><span><b class="truncate">${f.name || 'Document'}</b><small>${(f.name || '').split('.').pop().toUpperCase()} · ${fileSize(f.size || 0)}</small></span>${icon('download')}</a>`;
    const big = !f && onlyEmoji(m.text);
    return html`${media}${m.text ? html`<div class="wa-text ${big ? 'big' : ''}">${fmtText(m.text)}</div>` : ''}`;
  }

  function msgHtml(m, prev, next, group) {
    const mine = m.from === session.uid;
    const first = !prev || prev.from !== m.from || prev.kind === 'system' || millisOf(m.at) - millisOf(prev.at) > 10 * 60_000;
    const last = !next || next.from !== m.from || millisOf(next.at) - millisOf(m.at) > 10 * 60_000;
    const reacts = Object.entries(m.reactions || {}).filter(([, u]) => u.length);
    const total = reacts.reduce((s, [, u]) => s + u.length, 0);
    const p = prof(m.from);
    const official = p?.official || ['admin', 'staff', 'avenue_admin'].includes(m.role);
    return html`
      <div class="wa-msg ${mine ? 'out' : 'in'} ${first ? 'first' : ''} ${last ? 'last' : ''} ${m.kind === 'image' && !m.text ? 'media' : ''} ${reacts.length ? 'has-react' : ''}" data-mid="${m.id}">
        ${group && !mine ? html`<span class="wa-mav">${last ? html`<button data-person="${m.from}" aria-label="${m.name}">${avatar(m.name, '', m.photo || p?.photo || '')}</button>` : ''}</span>` : ''}
        <div class="wa-bubble">
          ${group && !mine && first ? html`<button class="wa-from" data-person="${m.from}" style="color:${colorFor(m.from)}">${m.name}${official ? html`<span class="wa-badge">${m.role === 'avenue_admin' ? 'Avenue admin' : 'Estate office'}</span>` : p?.house ? html`<small>~ House ${p.house}</small>` : ''}</button>` : ''}
          ${m.replyTo && !m.deleted ? html`<button class="wa-quote" data-jump="${m.replyTo.id}" style="--qc:${colorFor(m.replyTo.from || '')}"><b>${m.replyTo.from === session.uid ? 'You' : m.replyTo.name}</b><span class="truncate">${m.replyTo.text}</span></button>` : ''}
          ${bodyOf(m)}
          <span class="wa-meta">${m.edited && !m.deleted ? html`<em>Edited</em>` : ''}${hhmm(toDate(m.at) || new Date())}${mine && !m.deleted ? ticks(tickState(m)) : ''}</span>
          ${m.deleted ? '' : html`<button class="wa-menu-btn" data-menu="${m.id}" aria-label="Message options">${icon('chevron-down')}</button>`}
          ${reacts.length ? html`<button class="wa-reacts" data-reacts="${m.id}" title="${reacts.map(([e, u]) => `${e} ${u.map((x) => (x === session.uid ? 'You' : prof(x)?.name?.split(' ')[0] || 'Neighbour')).join(', ')}`).join('\n')}">${reacts.slice(0, 3).map(([e]) => e)}${total > 1 ? html`<small>${total}</small>` : ''}</button>` : ''}
        </div>
      </div>`;
  }

  function drawLog(ticksOnly = false) {
    const inner = $('[data-inner]', pane); const log = $('[data-log]', pane);
    if (!inner) return;
    if (ticksOnly) { $$('.wa-msg.out', inner).forEach((n) => { const m = st.msgs.find((x) => x.id === n.dataset.mid); const t = n.querySelector('.wa-ticks'); if (m && t) t.outerHTML = String(ticks(tickState(m))); }); return; }
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 140;
    const before = log.scrollHeight - log.scrollTop;
    const group = st.chat?.type === 'group';
    const q = st.searching.toLowerCase();
    const rows = q ? st.msgs.filter((m) => !m.deleted && (m.text || m.file?.name || '').toLowerCase().includes(q)) : st.msgs;
    let lastDay = '';
    const out = [];
    if (!q && st.msgs.length >= st.limit) out.push(html`<button class="wa-more" data-a="more">${icon('arrow-up')}Load earlier messages</button>`);
    out.push(html`<div class="wa-sys"><span>${icon('lock')}${group ? `${chatTitle(st.chat)}: messages here are visible only to verified members of ${st.chat.avenue === 'all' ? 'the estate' : 'this avenue'} and estate officials.` : 'This private chat is visible only to the two of you.'}</span></div>`);
    rows.forEach((m, i) => {
      const day = dayLabel(millisOf(m.at) || Date.now());
      if (day !== lastDay) { out.push(html`<div class="wa-day"><span>${day}</span></div>`); lastDay = day; }
      if (m.kind === 'system') { out.push(html`<div class="wa-sys"><span>${m.text}</span></div>`); return; }
      out.push(msgHtml(m, rows[i - 1], rows[i + 1], group));
    });
    if (!rows.length) out.push(html`<div class="wa-hello">${q ? html`<p>No messages match "${st.searching}".</p>` : html`<span>👋</span><p>${group ? 'Be the first to greet your neighbours!' : `Say hello to ${chatTitle(st.chat).split(' ')[0]}.`}</p><div class="row" style="justify-content:center">${['👋 Hello neighbour!', 'Habari za asubuhi ☀️', 'Thank you 🙏'].map((t) => html`<button class="wa-chip" data-say="${t}">${t}</button>`)}</div>`}</div>`);
    mount(inner, out);
    if (nearBottom || !st._drawn) log.scrollTop = log.scrollHeight;
    else if (st._loadingMore) log.scrollTop = log.scrollHeight - before;
    st._drawn = true; st._loadingMore = false;
    updateDown();
  }

  function updateDown() {
    const log = $('[data-log]', pane); const b = $('[data-a="down"]', pane);
    if (!log || !b) return;
    const away = log.scrollHeight - log.scrollTop - log.clientHeight > 300;
    b.hidden = !away;
  }

  // ── Composer ──────────────────────────────────────────────────────────────
  let typingAt = 0;
  function bindPane() {
    const input = $('[data-input]', pane); const send = $('[data-a="send"]', pane); const log = $('[data-log]', pane);
    const grow = () => { input.style.height = 'auto'; input.style.height = `${Math.min(140, input.scrollHeight)}px`; const has = input.value.trim().length > 0; send.classList.toggle('on', has); mount(send, icon(has || st.editing ? 'send' : 'mic')); };
    input.addEventListener('input', () => { grow(); if (Date.now() - typingAt > 3000 && input.value.trim()) { typingAt = Date.now(); setTyping(st.cid, 'typing'); } });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); submit(); }
      if (e.key === 'Escape') { setReply(null); st.editing = null; input.value = ''; grow(); }
      if (e.key === 'ArrowUp' && !input.value) { const mine = [...st.msgs].reverse().find((m) => m.from === session.uid && m.kind === 'text' && !m.deleted); if (mine) startEdit(mine); }
    });
    input.addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); attachSheet(files); } });
    log.addEventListener('scroll', () => { updateDown(); closeFloating(); }, { passive: true });
    // Drag & drop anywhere on the conversation.
    let depth = 0;
    pane.addEventListener('dragenter', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { depth++; pane.classList.add('dragging'); } });
    pane.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) pane.classList.remove('dragging'); });
    pane.addEventListener('dragover', (e) => e.preventDefault());
    pane.addEventListener('drop', (e) => { e.preventDefault(); depth = 0; pane.classList.remove('dragging'); const files = [...(e.dataTransfer?.files || [])]; if (files.length) attachSheet(files); });
    // Swipe a bubble right to reply (phones).
    let sx = 0; let sy = 0; let row = null; let timer = 0;
    log.addEventListener('touchstart', (e) => { row = e.target.closest('.wa-msg'); sx = e.touches[0].clientX; sy = e.touches[0].clientY; clearTimeout(timer); if (row) timer = setTimeout(() => { const m = st.msgs.find((x) => x.id === row.dataset.mid); if (m && !m.deleted) msgMenu(m, row.querySelector('.wa-bubble')); }, 480); }, { passive: true });
    log.addEventListener('touchmove', (e) => { if (!row) return; const dx = e.touches[0].clientX - sx; if (Math.abs(e.touches[0].clientY - sy) > 12 || Math.abs(dx) > 8) clearTimeout(timer); if (dx > 0 && Math.abs(e.touches[0].clientY - sy) < 30) row.style.transform = `translateX(${Math.min(dx, 80)}px)`; }, { passive: true });
    log.addEventListener('touchend', (e) => { clearTimeout(timer); if (!row) return; const dx = e.changedTouches[0].clientX - sx; row.style.transform = ''; if (dx > 64) { const m = st.msgs.find((x) => x.id === row.dataset.mid); if (m && !m.deleted) setReply(m); } row = null; });
    $('[data-findq]', pane)?.addEventListener('input', (e) => { st.searching = e.target.value; drawLog(); });
    grow();
    if (matchMedia('(min-width: 900px)').matches) input.focus();
  }

  function setReply(m) {
    st.reply = m ? { id: m.id, from: m.from, name: m.from === session.uid ? 'You' : m.name, text: (m.text || (m.kind === 'image' ? '📷 Photo' : m.kind === 'audio' ? '🎤 Voice note' : m.file?.name || '')).slice(0, 140) } : null;
    const box = $('[data-reply]', pane); if (!box) return;
    box.hidden = !st.reply && !st.editing;
    if (st.reply) mount(box, html`<div class="wa-quote" style="--qc:${colorFor(st.reply.from)}"><b>${st.reply.name}</b><span class="truncate">${st.reply.text}</span></div><button class="icon-btn" data-a="noreply" aria-label="Cancel reply">${icon('x')}</button>`);
    $('[data-input]', pane)?.focus();
  }
  function startEdit(m) {
    st.editing = m; st.reply = null;
    const box = $('[data-reply]', pane); box.hidden = false;
    mount(box, html`<div class="wa-quote" style="--qc:var(--c)"><b>${icon('pencil')} Edit message</b><span class="truncate">${m.text}</span></div><button class="icon-btn" data-a="noreply" aria-label="Cancel edit">${icon('x')}</button>`);
    const input = $('[data-input]', pane); input.value = m.text; input.dispatchEvent(new Event('input')); input.focus();
  }

  async function submit() {
    const input = $('[data-input]', pane); const text = input.value.trim();
    if (!text) { startRecording(); return; }
    const cid = st.cid; const reply = st.reply; const editing = st.editing;
    input.value = ''; input.dispatchEvent(new Event('input')); setReply(null); st.editing = null; $('[data-reply]', pane).hidden = true;
    setTyping(cid, '');
    try {
      if (editing) await editMessage(cid, editing.id, text);
      else await sendMessage(cid, { text, replyTo: reply });
    } catch (e) { toastError(e); input.value = text; }
  }

  // ── Attachments ───────────────────────────────────────────────────────────
  const kindOf = (f) => (/^image\//.test(f.type) ? 'image' : /^video\//.test(f.type) ? 'video' : /^audio\//.test(f.type) ? 'audio' : 'file');
  function attachSheet(files) {
    files = files.slice(0, 10);
    const urls = files.map((f) => (/^(image|video)\//.test(f.type) ? URL.createObjectURL(f) : ''));
    let i = 0;
    const sheet = document.createElement('div');
    sheet.className = 'wa-sheet';
    const draw = () => mount(sheet, html`
      <header><button class="icon-btn" data-s="close" aria-label="Cancel">${icon('x')}</button><b>${files.length > 1 ? `${files.length} files` : files[0].name}</b></header>
      <div class="wa-sheet-view">${kindOf(files[i]) === 'image' ? html`<img src="${urls[i]}" alt="">` : kindOf(files[i]) === 'video' ? html`<video src="${urls[i]}" controls playsinline></video>`
        : html`<div class="wa-sheet-doc">${icon('file-text')}<b>${files[i].name}</b><small>${fileSize(files[i].size)} · ${(files[i].name.split('.').pop() || '').toUpperCase()}</small></div>`}</div>
      <div class="wa-sheet-foot">
        <input data-caption placeholder="Add a caption…" maxlength="1000" value="${sheet._cap || ''}">
        <div class="wa-thumbs">${files.map((f, k) => html`<button class="${k === i ? 'on' : ''}" data-s="pick" data-k="${k}">${urls[k] && kindOf(f) === 'image' ? html`<img src="${urls[k]}" alt="">` : icon(kindOf(f) === 'video' ? 'video' : 'file')}</button>`)}<button data-s="add" aria-label="Add more">${icon('plus')}</button></div>
        <button class="wa-send on" data-s="send" aria-label="Send">${icon('send')}</button>
      </div>`);
    draw();
    pane.append(sheet);
    setTimeout(() => $('[data-caption]', sheet)?.focus(), 50);
    const close = () => { urls.forEach((u) => u && URL.revokeObjectURL(u)); sheet.remove(); };
    sheet.addEventListener('input', (e) => { if (e.target.matches('[data-caption]')) sheet._cap = e.target.value; });
    sheet.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('[data-s="send"]', sheet).click(); } if (e.key === 'Escape') close(); });
    sheet.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-s]'); if (!b) return;
      if (b.dataset.s === 'close') close();
      if (b.dataset.s === 'pick') { i = Number(b.dataset.k); draw(); }
      if (b.dataset.s === 'add') { const more = await pickFiles({ multiple: true }); more.forEach((f) => { files.push(f); urls.push(/^(image|video)\//.test(f.type) ? URL.createObjectURL(f) : ''); }); draw(); }
      if (b.dataset.s === 'send') {
        const caption = sheet._cap || ''; const cid = st.cid; const reply = st.reply;
        close(); setReply(null);
        await sendFiles(cid, files, caption, reply);
      }
    });
  }

  async function sendFiles(cid, files, caption = '', reply = null) {
    const note = toastProgress(files.length);
    for (const [k, f] of files.entries()) {
      try {
        if (f.size > 95 * 1048576) throw new Error(`${f.name} is larger than 95 MB.`);
        const up = await uploadFile(f, 'chat');
        await sendMessage(cid, { kind: kindOf(f) === 'audio' ? 'file' : kindOf(f), text: k === 0 ? caption : '', file: { url: up.url, name: up.name || f.name, type: up.type || f.type, size: up.size || f.size }, replyTo: k === 0 ? reply : null });
        note(k + 1);
      } catch (e) { toastError(e); }
    }
    note(-1);
  }
  function toastProgress(n) {
    const bar = document.createElement('div'); bar.className = 'wa-upload';
    pane.append(bar);
    const set = (k) => { if (k < 0) { bar.remove(); return; } mount(bar, html`<span class="spinner"></span>Sending ${Math.min(k + 1, n)} of ${n}…`); };
    set(0);
    return set;
  }

  // ── Voice notes ───────────────────────────────────────────────────────────
  let rec = null;
  async function startRecording() {
    if (rec) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { toast('Voice notes are not supported on this browser.', 'bad'); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch { toast('Allow the microphone to record a voice note.', 'bad'); return; }
    const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = []; const started = Date.now(); const cid = st.cid;
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec = { mr, stream, started, cancel: false, timer: setInterval(() => { const t = $('[data-rectime]', pane); if (t) t.textContent = fmtDur((Date.now() - started) / 1000); if ((Date.now() - started) > 5 * 60_000) stopRecording(false); }, 250), typing: setInterval(() => setTyping(cid, 'recording'), 3000) };
    setTyping(cid, 'recording');
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const r = rec; rec = null; clearInterval(r.timer); clearInterval(r.typing);
      $('[data-bar]', pane).hidden = false; $('[data-recbar]', pane).hidden = true; setTyping(cid, '');
      const duration = (Date.now() - started) / 1000;
      if (r.cancel || duration < 0.8) return;
      const mime = (mr.mimeType || type || 'audio/webm').split(';')[0];
      const file = new File(chunks, `voice-note-${Date.now()}.${mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'}`, { type: mime });
      try {
        const up = await uploadFile(file, 'chat');
        await sendMessage(cid, { kind: 'audio', file: { url: up.url, name: file.name, type: mime, size: file.size, duration: Math.round(duration) }, replyTo: st.reply });
        setReply(null);
      } catch (e) { toastError(e); }
    };
    mr.start(250);
    $('[data-bar]', pane).hidden = true; $('[data-recbar]', pane).hidden = false;
  }
  const stopRecording = (cancel) => { if (!rec) return; rec.cancel = cancel; rec.mr.stop(); };

  let playing = null;
  function playVoice(box) {
    const url = box.dataset.voice;
    if (playing && playing.box === box) { if (playing.a.paused) playing.a.play(); else playing.a.pause(); return; }
    if (playing) { playing.a.pause(); playing.box.classList.remove('playing'); mount($('[data-a="play"]', playing.box), icon('play')); }
    const a = new Audio(url); const bars = $$('[data-wave] i', box); const t = $('[data-vtime]', box);
    playing = { a, box };
    a.addEventListener('timeupdate', () => { const d = a.duration && Number.isFinite(a.duration) ? a.duration : Number(box.dataset.dur) || 1; const p = a.currentTime / d; bars.forEach((b, k) => b.classList.toggle('on', k / bars.length <= p)); t.textContent = fmtDur(a.currentTime); });
    a.addEventListener('play', () => { box.classList.add('playing'); mount($('[data-a="play"]', box), icon('pause')); });
    a.addEventListener('pause', () => { box.classList.remove('playing'); mount($('[data-a="play"]', box), icon('play')); });
    a.addEventListener('ended', () => { bars.forEach((b) => b.classList.remove('on')); t.textContent = fmtDur(box.dataset.dur); playing = null; });
    $('[data-wave]', box).onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); const d = a.duration && Number.isFinite(a.duration) ? a.duration : Number(box.dataset.dur); if (d) a.currentTime = ((e.clientX - r.left) / r.width) * d; };
    a.play().catch(() => toast('This voice note could not be played on this device.', 'bad'));
  }

  // ── Floating menus: message options, emoji, attach ────────────────────────
  function closeFloating() { $$('.wa-pop', root).forEach((p) => p.remove()); }
  function msgMenu(m, anchor) {
    closeFloating();
    const mine = m.from === session.uid;
    const canEdit = mine && m.kind === 'text' && Date.now() - millisOf(m.at) < 15 * 60_000;
    const pop = document.createElement('div'); pop.className = 'wa-pop';
    mount(pop, html`
      <div class="wa-quick">${QUICK.map((e) => html`<button data-react="${e}" class="${(m.reactions?.[e] || []).includes(session.uid) ? 'on' : ''}">${e}</button>`)}<button data-react="+" aria-label="More reactions">${icon('plus')}</button></div>
      <div class="wa-opts">
        <button data-o="reply">${icon('reply')}Reply</button>
        ${m.text ? html`<button data-o="copy">${icon('copy')}Copy</button>` : ''}
        ${m.file ? html`<a href="${m.file.url}" target="_blank" rel="noopener" download="${m.file.name || 'file'}">${icon('download')}Download</a>` : ''}
        ${!mine && st.chat?.type === 'group' ? html`<button data-o="dm">${icon('message-circle')}Message ${m.name.split(' ')[0]}</button>` : ''}
        ${canEdit ? html`<button data-o="edit">${icon('pencil')}Edit</button>` : ''}
        ${mine ? html`<button data-o="info">${icon('info')}Info</button>` : ''}
        ${mine || isEstateStaff() || session.role === 'avenue_admin' ? html`<button data-o="delete" class="danger">${icon('trash-2')}Delete for everyone</button>` : ''}
      </div>`);
    root.append(pop);
    const r = anchor.getBoundingClientRect(); const box = root.getBoundingClientRect();
    const w = pop.offsetWidth; const h = pop.offsetHeight;
    let left = mine ? r.right - box.left - w : r.left - box.left; left = Math.max(8, Math.min(left, box.width - w - 8));
    let top = r.bottom - box.top + 6; if (top + h > box.height - 8) top = Math.max(8, r.top - box.top - h - 6);
    Object.assign(pop.style, { left: `${left}px`, top: `${top}px` });
    pop.addEventListener('click', async (e) => {
      const re = e.target.closest('[data-react]'); const o = e.target.closest('[data-o]');
      if (re) {
        if (re.dataset.react === '+') { closeFloating(); emojiPanel((em) => react(st.cid, m, em).catch(toastError), anchor); return; }
        remember(re.dataset.react); closeFloating(); react(st.cid, m, re.dataset.react).catch(toastError); return;
      }
      if (!o) return;
      closeFloating();
      if (o.dataset.o === 'reply') setReply(m);
      if (o.dataset.o === 'copy') { navigator.clipboard?.writeText(m.text).then(() => toast('Message copied.', 'info')); }
      if (o.dataset.o === 'edit') startEdit(m);
      if (o.dataset.o === 'dm') dm(m.from);
      if (o.dataset.o === 'delete') deleteMessage(st.cid, m.id).catch(toastError);
      if (o.dataset.o === 'info') {
        const at = millisOf(m.at);
        const seen = st.otherReads.filter((x) => x.at >= at);
        const { openModal } = await import('./modal.js');
        openModal({ title: 'Message info', size: 'sm', body: html`<div class="wa-info-msg"><div class="wa-msg out last first"><div class="wa-bubble">${bodyOf(m)}</div></div>
          <h4>${icon('check-check')}Read by ${seen.length}</h4>${seen.length ? seen.map((x) => html`<div class="wa-irow">${avatar(prof(x.uid)?.name || '?', '', prof(x.uid)?.photo || '')}<span><b>${prof(x.uid)?.name || 'Neighbour'}</b><small>${dayLabel(x.at)} at ${hhmm(new Date(x.at))}</small></span></div>`) : html`<p class="muted small">Nobody has read it yet.</p>`}</div>` });
      }
    });
  }

  function emojiPanel(onPick, anchor = null) {
    const own = !anchor;
    const holder = own ? $('[data-emoji]', pane) : (() => { const p = document.createElement('div'); p.className = 'wa-pop wa-emoji floating'; root.append(p); const r = anchor.getBoundingClientRect(); const b = root.getBoundingClientRect(); Object.assign(p.style, { left: `${Math.max(8, Math.min(r.left - b.left, b.width - 340))}px`, top: `${Math.max(8, Math.min(r.bottom - b.top + 6, b.height - 330))}px` }); return p; })();
    let cat = recent().length ? 'recent' : 'smileys'; let q = '';
    const cats = [{ id: 'recent', icon: '🕘', name: 'Recent', list: recent() }, ...CATEGORIES];
    const draw = () => {
      const listNow = q ? searchEmoji(q) : (cats.find((c) => c.id === cat)?.list || []);
      mount(holder, html`
        <div class="wa-etabs">${cats.map((c) => html`<button class="${c.id === cat && !q ? 'on' : ''}" data-cat="${c.id}" title="${c.name}">${c.icon}</button>`)}</div>
        <label class="wa-esearch">${icon('search')}<input data-eq placeholder="Search emoji" value="${q}"></label>
        <div class="wa-egrid"><small>${q ? 'Search results' : cats.find((c) => c.id === cat)?.name}</small>${listNow.length ? listNow.map((e) => html`<button data-em="${e}">${e}</button>`) : html`<p class="muted small">${q ? 'No emoji found.' : 'Emoji you use will appear here.'}</p>`}</div>`);
      const qi = $('[data-eq]', holder); if (q) { qi.focus(); qi.setSelectionRange(q.length, q.length); }
    };
    holder.hidden = false;
    draw();
    holder.oninput = (e) => { if (e.target.matches('[data-eq]')) { q = e.target.value; draw(); } };
    holder.onclick = (e) => {
      e.stopPropagation();
      const c = e.target.closest('[data-cat]'); if (c) { cat = c.dataset.cat; q = ''; draw(); return; }
      const em = e.target.closest('[data-em]'); if (em) { remember(em.dataset.em); onPick(em.dataset.em); if (!own) closeFloating(); }
    };
  }
  function insertAtCursor(text) {
    const input = $('[data-input]', pane);
    const s = input.selectionStart ?? input.value.length; const e2 = input.selectionEnd ?? s;
    input.value = input.value.slice(0, s) + text + input.value.slice(e2);
    input.selectionStart = input.selectionEnd = s + text.length;
    input.dispatchEvent(new Event('input'));
  }

  // ── Info panel (group or contact) ─────────────────────────────────────────
  function drawInfo() {
    const c = st.chat; if (!c) return;
    root.classList.add('show-info');
    const media = st.msgs.filter((m) => m.kind === 'image' && !m.deleted).slice(-9).reverse();
    if (c.type === 'group') {
      const members = avenueMembers(c.avenue).sort((a, b) => Number(Boolean(b.official)) - Number(Boolean(a.official)) || a.name.localeCompare(b.name));
      mount(info, html`
        <header class="wa-ihead"><button class="icon-btn" data-a="noinfo" aria-label="Close">${icon('x')}</button><b>Group info</b></header>
        <div class="wa-ibody">
          <div class="wa-ihero"><span class="avatar avatar-xl wa-gav" style="--av:${avColor(c.avenue)}">${c.avenue === 'all' ? html`<img src="/assets/brand/mark.png" alt="">` : icon('users-round')}</span><h3>${chatTitle(c)}</h3><p>Group · ${members.length} member${members.length === 1 ? '' : 's'}</p></div>
          <p class="wa-idesc">${c.description || (c.avenue === 'all' ? 'The whole Vigilance Homes family: every avenue, every household.' : `Neighbours of ${avName(c.avenue)}. Be kind, be helpful, look out for each other.`)}</p>
          ${media.length ? html`<h4>Media</h4><div class="wa-imedia">${media.map((m) => html`<button data-zoom="${m.file.url}"><img src="${m.file.url}" alt="" loading="lazy"></button>`)}</div>` : ''}
          <h4>${members.length} members</h4>
          <div class="wa-imembers">${members.map((p) => html`<button class="wa-irow" data-person="${p.id}">${avatar(p.name, '', p.photo || '')}<span><b>${p.id === session.uid ? 'You' : p.name}</b><small>${p.about || (p.house ? `House ${p.house}` : '')}</small></span>${p.official ? html`<i class="wa-badge">${p.role === 'avenue_admin' ? 'Avenue admin' : 'Estate office'}</i>` : ''}</button>`)}</div>
        </div>`);
    } else {
      const other = (c.members || []).find((m) => m !== session.uid); const p = prof(other) || { name: chatTitle(c) };
      mount(info, html`
        <header class="wa-ihead"><button class="icon-btn" data-a="noinfo" aria-label="Close">${icon('x')}</button><b>Contact info</b></header>
        <div class="wa-ibody">
          <div class="wa-ihero">${p.photo ? html`<button class="avatar avatar-xl" data-zoom="${p.photo}"><img src="${p.photo}" alt=""></button>` : html`<span class="avatar avatar-xl">${initials(p.name)}</span>`}<h3>${p.name}</h3><p>${lastSeen(p) || avName(p.avenue)}</p></div>
          ${p.about ? html`<h4>About</h4><p class="wa-idesc">${p.about}</p>` : ''}
          <div class="wa-ifacts">${p.avenue ? html`<span>${icon('map-pin')}${avName(p.avenue)}${p.house ? ` · House ${p.house}` : ''}</span>` : ''}${p.official ? html`<span>${icon('shield-check')}${p.role === 'avenue_admin' ? 'Avenue admin' : 'Estate office'}</span>` : ''}${p.phonePublic ? html`<a href="tel:${p.phonePublic}">${icon('phone')}${p.phonePublic}</a>` : ''}</div>
          ${media.length ? html`<h4>Media</h4><div class="wa-imedia">${media.map((m) => html`<button data-zoom="${m.file.url}"><img src="${m.file.url}" alt="" loading="lazy"></button>`)}</div>` : ''}
        </div>`);
    }
  }
  function personCard(uid) {
    const p = prof(uid); if (!p) return;
    import('./modal.js').then(({ openModal }) => {
      const m = openModal({
        title: p.name, size: 'sm',
        body: html`<div class="wa-person">${p.photo ? html`<img src="${p.photo}" alt="${p.name}">` : html`<span class="avatar avatar-xl">${initials(p.name)}</span>`}
          <p class="muted">${lastSeen(p) || ''}</p>${p.about ? html`<p>${p.about}</p>` : ''}
          <div class="wa-ifacts">${p.avenue ? html`<span>${icon('map-pin')}${avName(p.avenue)}${p.house ? ` · House ${p.house}` : ''}</span>` : ''}${p.official ? html`<span>${icon('shield-check')}${p.role === 'avenue_admin' ? 'Avenue admin' : 'Estate office'}</span>` : ''}</div></div>`,
        foot: uid === session.uid ? '' : html`<button class="btn btn-primary btn-block" data-msg>${icon('message-circle')}Message ${p.name.split(' ')[0]}</button>`,
      });
      m.el.querySelector('[data-msg]')?.addEventListener('click', () => { m.close(); dm(uid); });
    });
  }
  async function dm(uid) {
    const p = prof(uid) || { id: uid, name: 'Neighbour' };
    try { const id = await openDirect({ id: uid, name: p.name }); open(id); } catch (e) { toastError(e); }
  }
  function newChat() {
    import('./modal.js').then(({ openModal }) => {
      const people = Object.values(st.profiles).filter((p) => p.id !== session.uid && p.active !== false);
      const groups = [['Estate office', people.filter((p) => p.official)], [isResident() ? avName(session.avenue) : 'Residents', people.filter((p) => !p.official)]];
      const m = openModal({
        title: 'New chat', size: 'sm',
        body: html`<label class="wa-search">${icon('search')}<input data-pq placeholder="Search name or house number" autofocus></label><div class="wa-people" data-people></div>`,
      });
      const draw = (q = '') => mount($('[data-people]', m.el), groups.map(([g, rows]) => {
        const shown = rows.filter((p) => !q || `${p.name} ${p.house || ''}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
        return shown.length ? html`<div class="wa-sub">${g}</div>${shown.map((p) => html`<button class="wa-irow" data-pick="${p.id}">${avatar(p.name, '', p.photo || '')}<span><b>${p.name}</b><small>${p.about || (p.house ? `House ${p.house} · ${avName(p.avenue)}` : avName(p.avenue))}</small></span></button>`)}` : '';
      }));
      draw();
      $('[data-pq]', m.el).addEventListener('input', (e) => draw(e.target.value));
      m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) { m.close(); dm(b.dataset.pick); } });
    });
  }

  // ── Events ────────────────────────────────────────────────────────────────
  root.addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { st.q = e.target.value; drawList(); } });
  root.addEventListener('click', (e) => {
    const t = e.target;
    if (!t.closest('.wa-pop') && !t.closest('[data-menu]') && !t.closest('[data-emoji]') && !t.closest('[data-a="emoji"]')) { closeFloating(); const ep = $('[data-emoji]', pane); if (ep && !ep.hidden) ep.hidden = true; }
    if (!t.closest('[data-attach]') && !t.closest('[data-a="attach"]')) { const ap = $('[data-attach]', pane); if (ap) ap.hidden = true; }
    const f = t.closest('[data-f]'); if (f) { st.filter = f.dataset.f; $$('[data-f]', root).forEach((b) => b.classList.toggle('on', b === f)); drawList(); return; }
    const o = t.closest('[data-open]'); if (o) { open(o.dataset.open); return; }
    const d = t.closest('[data-dm]'); if (d) { dm(d.dataset.dm); return; }
    const per = t.closest('[data-person]'); if (per) { personCard(per.dataset.person); return; }
    const z = t.closest('[data-zoom]'); if (z) { import('../site/layout.js').then((L) => L.lightbox([z], 0)); return; }
    const mb = t.closest('[data-menu]'); if (mb) { const m = st.msgs.find((x) => x.id === mb.dataset.menu); if (m) msgMenu(m, mb.closest('.wa-bubble')); return; }
    const rc = t.closest('[data-reacts]'); if (rc) { const m = st.msgs.find((x) => x.id === rc.dataset.reacts); if (m) msgMenu(m, rc.closest('.wa-bubble')); return; }
    const j = t.closest('[data-jump]'); if (j) { const n = $(`[data-mid="${j.dataset.jump}"]`, pane); if (n) { n.scrollIntoView({ behavior: 'smooth', block: 'center' }); n.classList.add('flash'); setTimeout(() => n.classList.remove('flash'), 1600); } return; }
    const say = t.closest('[data-say]'); if (say) { sendMessage(st.cid, { text: say.dataset.say }).catch(toastError); return; }
    const ak = t.closest('[data-attach-k]');
    if (ak) {
      $('[data-attach]', pane).hidden = true;
      const k = ak.dataset.attachK;
      if (k === 'rec') { startRecording(); return; }
      pickFiles(k === 'doc' ? { multiple: true, accept: '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,application/pdf' } : k === 'camera' ? { accept: 'image/*', capture: 'environment' } : { multiple: true, accept: 'image/*,video/*' }).then((files) => files.length && attachSheet(files));
      return;
    }
    const a = t.closest('[data-a]'); if (!a) return;
    const act = a.dataset.a;
    if (act === 'new') newChat();
    if (act === 'back') { root.classList.remove('show-thread', 'show-info'); offPane(); st.cid = ''; st.chat = null; history.replaceState({}, '', base); drawList(); emptyPane(); }
    if (act === 'send') submit();
    if (act === 'emoji') { const ep = $('[data-emoji]', pane); if (!ep.hidden) { ep.hidden = true; return; } emojiPanel((em) => insertAtCursor(em)); }
    if (act === 'attach') { const ap = $('[data-attach]', pane); ap.hidden = !ap.hidden; }
    if (act === 'noreply') { setReply(null); if (st.editing) { st.editing = null; const i = $('[data-input]', pane); i.value = ''; i.dispatchEvent(new Event('input')); } $('[data-reply]', pane).hidden = true; }
    if (act === 'down') { const log = $('[data-log]', pane); log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' }); }
    if (act === 'more') { st.limit += 60; st._loadingMore = true; subscribe(); }
    if (act === 'play') playVoice(a.closest('[data-voice]'));
    if (act === 'rec-cancel') stopRecording(true);
    if (act === 'rec-send') stopRecording(false);
    if (act === 'info') { if (root.classList.contains('show-info')) { root.classList.remove('show-info'); st.infoOpen = false; } else { st.infoOpen = true; drawInfo(); } }
    if (act === 'noinfo') { root.classList.remove('show-info'); st.infoOpen = false; }
    if (act === 'search') { const box = $('[data-find]', pane); box.hidden = !box.hidden; if (box.hidden) { st.searching = ''; $('[data-findq]', pane).value = ''; drawLog(); } else $('[data-findq]', pane).focus(); }
  });

  emptyPane();
  if (initial) root.classList.add('show-thread');
  return () => { offPane(); subs.forEach((o) => o()); if (rec) stopRecording(true); playing?.a.pause(); if (st.cid) setTyping(st.cid, ''); };
}

export { navigate };
