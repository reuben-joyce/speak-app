// Speak's public page. The radio plays recorded lines through Speak's own formatter (speak-core.js), so what
// it types is what the app would type. No network calls, no tracking.
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const core = window.SpeakCore;

  // ── showing what changed ───────────────────────────────
  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const key = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

  /** The typed text as HTML, with the words Speak changed (not just recased or repunctuated) marked. */
  function marked(said, typed) {
    const a = said.split(/\s+/).map(key).filter(Boolean);
    const parts = typed.split(/(\s+)/);
    const b = parts.map((p, i) => ({ p, i, k: /^\s*$/.test(p) ? null : key(p) })).filter((t) => t.k !== null);
    // longest common subsequence over word keys
    const m = a.length, n = b.length;
    const L = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--)
      L[i][j] = a[i] === b[j].k && b[j].k ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const keep = new Set();
    for (let i = 0, j = 0; i < m && j < n;) {
      if (a[i] === b[j].k && b[j].k) { keep.add(b[j].i); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
    }
    let out = '', open = false;
    parts.forEach((p, i) => {
      const space = /^\s*$/.test(p);
      const change = !space && !keep.has(i);
      if (change && !open) { out += '<mark>'; open = true; }
      if (!change && !space && open) { out += '</mark>'; open = false; }
      if (space && open) {
        // keep a run of changed words in one mark, but close it at a line break
        let j = i + 1;
        while (j < parts.length && /^\s*$/.test(parts[j])) j++;
        const nextChanged = j < parts.length && !keep.has(j);
        if (!nextChanged || /\n/.test(p)) { out += '</mark>'; open = false; }
      }
      out += esc(p);
    });
    if (open) out += '</mark>';
    return out;
  }

  const format = (said, words = []) => (core ? core.cleanup(said, words) : said);

  // ── the radio ──────────────────────────────────────────
  const DEMOS = [
    { app: 'Mail', said: 'Um, can we move the call to three thirty pm question mark' },
    { app: 'Chat', said: "The desk is about two metres wide, so uh, it'll fit. New paragraph. Thanks, Sam." },
    { app: 'Calendar', said: 'Meet Tuesday at nine am. Scratch that. Meet Wednesday at ten am.' },
    { app: 'Notes', said: 'Dot point milk, dot point eggs, dot point bread.' },
    { app: 'Messages', said: 'Ask priya kowalczyk to send it by five pm.', words: ['Priya', 'Kowalczyk'] },
    { app: 'Slack', said: "It's fifteen percent off until Friday, all caps today only end caps." },
  ];

  const radio = $('.radio');
  const glass = $('[data-glass]');
  const heard = $('[data-heard]');
  const typed = $('[data-typed]');
  const announce = $('[data-announce]');
  const lamp = $('[data-lamp]');
  const bars = $$('[data-bars] i');
  const talk = $('[data-talk]');
  const talkLabel = $('[data-talk-label]');
  const appLabel = $('[data-app]');
  const nEl = $('[data-demo-n]');
  const capskey = $('[data-capskey]');
  const squelchEl = $('.squelch');
  $('[data-demo-of]').textContent = DEMOS.length;

  let index = 0;          // the line shown now; the next transmission plays index + 1
  let live = null;        // { demo, words, shown, timer, pressedAt, done }

  function setBars(level) { bars.forEach((b, i) => b.classList.toggle('on', i < level)); }

  function runSquelch() {
    if (reduced.matches) return;
    squelchEl.classList.remove('run'); void squelchEl.offsetWidth; squelchEl.classList.add('run');
  }

  function show(i) {
    const d = DEMOS[i];
    const out = format(d.said, d.words);
    heard.textContent = d.said;
    typed.innerHTML = marked(d.said, out);
    appLabel.textContent = 'Typing in ' + d.app;
    nEl.textContent = i + 1;
    if (!reduced.matches) { typed.classList.remove('flicker'); void typed.offsetWidth; typed.classList.add('flicker'); }
    announce.textContent = `Heard: “${d.said}” Speak typed: “${out.replace(/\n+/g, ' ')}”`;
  }

  function streamNext() {
    if (!live) return;
    if (live.shown >= live.words.length) {
      live.done = true; setBars(1); talkLabel.textContent = 'Let go to type';
      // a tap plays the line to the end; and a missed key-up (a Mac's Caps Lock) still finishes it
      live.timer = setTimeout(release, live.auto ? 450 : 2600);
      return;
    }
    const w = live.words[live.shown++];
    const span = document.createElement('span');
    span.className = 'w';
    span.textContent = (live.shown > 1 ? ' ' : '') + w;
    heard.append(span);
    setBars(2 + Math.floor(Math.random() * 3));
    live.timer = setTimeout(streamNext, 150 + Math.min(w.length, 9) * 24 + (/[.,?]$/.test(w) ? 160 : 0));
  }

  function press(source) {
    if (live) return;
    const next = (index + 1) % DEMOS.length;
    const demo = DEMOS[next];
    live = { demo, next, words: demo.said.split(/\s+/), shown: 0, timer: 0, pressedAt: performance.now(), source, done: false, auto: false };
    radio.classList.add('live');
    talk.classList.add('on');
    talk.setAttribute('aria-pressed', 'true');
    lamp.classList.add('on');
    capskey && capskey.classList.toggle('down', source === 'caps');
    talkLabel.textContent = 'Talking';
    appLabel.textContent = 'Typing in ' + demo.app;
    nEl.textContent = next + 1;
    heard.textContent = '';
    typed.innerHTML = '<span class="listening cap">Listening</span>';
    if (reduced.matches) { heard.textContent = demo.said; live.shown = live.words.length; live.done = true; setBars(3); talkLabel.textContent = 'Let go to type'; live.timer = setTimeout(release, 2600); return; }
    streamNext();
  }

  function release() {
    if (!live) return;
    const l = live;
    clearTimeout(l.timer);
    // a quick tap, or Enter, plays the whole line instead of cutting it off
    if (!l.done && !l.auto && performance.now() - l.pressedAt < 320) { l.auto = true; streamNext(); return; }
    if (!l.done) {
      // let go mid-sentence: the rest of what was said arrives at once
      heard.textContent = l.words.join(' ');
    }
    live = null;
    index = l.next;
    radio.classList.remove('live');
    talk.classList.remove('on');
    talk.setAttribute('aria-pressed', 'false');
    lamp.classList.remove('on');
    capskey && capskey.classList.remove('down');
    setBars(0);
    talkLabel.textContent = 'Hold to talk';
    runSquelch();
    setTimeout(() => show(index), reduced.matches ? 0 : 160);
  }

  talk.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; e.preventDefault(); try { talk.setPointerCapture(e.pointerId); } catch {} press('pointer'); });
  talk.addEventListener('pointerup', () => { if (live && live.source === 'pointer') release(); });
  talk.addEventListener('pointercancel', () => { if (live && live.source === 'pointer') release(); });
  talk.addEventListener('contextmenu', (e) => e.preventDefault());
  talk.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press('key'); if (e.key === 'Enter') release(); }
  });
  talk.addEventListener('keyup', (e) => { if (e.key === ' ' && live && live.source === 'key') { e.preventDefault(); release(); } });
  talk.addEventListener('blur', () => { if (live && live.source !== 'caps') release(); });

  const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  addEventListener('keydown', (e) => {
    if (e.key !== 'CapsLock' || e.repeat || typing(document.activeElement)) return;
    if (live && live.source === 'caps') release(); else press('caps');
  });
  addEventListener('keyup', (e) => { if (e.key === 'CapsLock' && live && live.source === 'caps') release(); });
  addEventListener('blur', () => { if (live) release(); });

  // the backlight comes up once, over a readout that is already there
  if (!reduced.matches) {
    glass.animate([{ backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--lcd-dim').trim() }, { backgroundColor: getComputedStyle(glass).backgroundColor }],
      { duration: 760, easing: 'cubic-bezier(.16,1,.3,1)' });
    setTimeout(runSquelch, 120);
    lamp.animate([{ opacity: .2 }, { opacity: 1, offset: .2 }, { opacity: .4, offset: .35 }, { opacity: 1 }], { duration: 420, delay: 100, easing: 'steps(4, end)' });
  }
  show(0);

  // ── the log: every line run through the formatter ──────
  const LOG = [
    { tag: 'Fillers', said: 'Um, so the uh report is attached.' },
    { tag: 'Times', said: 'Can we do three thirty pm instead question mark' },
    { tag: 'Units', said: 'The bag weighs twenty five kilograms and it is two point five metres long.' },
    { tag: 'Paragraphs', said: 'Hi Sam, new paragraph the quote is attached.' },
    { tag: 'Scratch that', said: 'Send it Tuesday. Scratch that. Send it Wednesday.' },
    { tag: 'Lists', said: 'First, book the room. Second, send the invite. Finally, order lunch.' },
    { tag: 'Your words', said: 'Ask priya kowalczyk to bring the ipad.', words: ['Priya', 'Kowalczyk', 'iPad'] },
    { tag: 'Emphasis', said: 'This is all caps urgent end caps please.' },
    { tag: 'Odds and ends', said: 'Bring chairs, cables, et cetera. It is fifteen percent off.' },
  ];
  const log = $('[data-log]');
  if (log) {
    log.innerHTML = LOG.map((r) => {
      const out = format(r.said, r.words);
      return `<li><span class="tag cap">${esc(r.tag)}</span><p class="said">${esc(r.said)}</p><p class="out">${marked(r.said, out)}</p></li>`;
    }).join('');
  }

  // ── the bench: type a sentence, watch the glass ────────
  const benchIn = $('[data-bench-in]');
  const benchOut = $('[data-bench-out]');
  const benchWords = $('[data-bench-words]');
  function bench() {
    const words = benchWords.value.split(',').map((w) => w.trim()).filter(Boolean).slice(0, 40);
    const said = benchIn.value.slice(0, 600);
    benchOut.innerHTML = said.trim() ? marked(said, format(said, words)) : '<span class="empty">Nothing to type yet</span>';
  }
  if (benchIn && benchOut) { benchIn.addEventListener('input', bench); benchWords.addEventListener('input', bench); bench(); }

  // ── the phone: three gestures ──────────────────────────
  const handset = $('[data-handset]');
  const side = $('[data-side]');
  const compose = $('[data-compose]');
  const guide = $('[data-guide]');
  const COMPOSED = compose ? compose.innerHTML : '';
  const CARET = '<span class="caret"></span>';
  let phoneTimer = 0;
  function gesture(name) {
    clearTimeout(phoneTimer);
    $$('[data-gesture]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.gesture === name)));
    handset.dataset.state = name;
    guide.style.opacity = '1';
    compose.innerHTML = CARET;
    if (name === 'hold') {
      side.textContent = '‹ Slide to cancel';
      // then let go: the words are typed
      phoneTimer = setTimeout(() => { handset.dataset.state = 'typed'; guide.style.opacity = '0'; compose.innerHTML = COMPOSED; side.style.opacity = '0'; }, reduced.matches ? 900 : 1500);
      side.style.opacity = '1';
    } else if (name === 'lock') {
      side.textContent = 'Locked · tap to finish';
      side.style.opacity = '1';
    } else {
      side.style.opacity = '0';
    }
  }
  if (handset) {
    $$('[data-gesture]').forEach((b) => b.addEventListener('click', () => gesture(b.dataset.gesture)));
    // shown let-go by default, so the result is on screen before anyone touches anything
    handset.dataset.state = 'typed'; guide.style.opacity = '0'; side.style.opacity = '0';
  }

  // ── downloads: put the visitor's own platform first ────
  const isAndroid = /Android/i.test(navigator.userAgent);
  if (isAndroid) {
    $$('[data-platform-actions]').forEach((row) => { const a = $('[data-dl="android"]', row); if (a) row.prepend(a); });
    $$('[data-dl="android"]', $('.actions') || document).forEach((a) => { a.classList.remove('key-light'); a.classList.add('key-dark'); });
    $$('.actions [data-dl="windows"]').forEach((a) => { a.classList.remove('key-dark'); a.classList.add('key-light'); });
  }
})();
