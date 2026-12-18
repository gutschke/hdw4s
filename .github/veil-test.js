#!/usr/bin/env node
// The card "Your desktop is starting" over a session page, driven with no browser.
//
//   node .github/veil-test.js BUILT-PAGE.html
//
// Prints one "ok <name>" or "FAIL <name>" per check; exits non-zero on a failure.
//
// Real: the card's whole script and fetchIncarnation(), cut from the built page.
// Stood in for: the clock, the server's answer, the elements, and the canvas, which
// scales bilinearly from four neighbours. The pictures are drawn here after a
// screenshot of an empty GNOME 50 desktop; none has been through a video encoder.
'use strict';
const html = require('fs').readFileSync(process.argv[2], 'utf8');
const cut = (from, to) => {
  const i = html.indexOf(from), j = html.indexOf(to, i);
  if (i < 0 || j < 0) throw new Error('not in the page: ' + from);
  return html.slice(i, j);
};
const born = html.includes('  var desktopBorn') ? '  var desktopBorn' : '  function fetchIncarnation(';
const SRC = cut(born, '\n  function show(') +
            cut('  var VEIL_', '\n  function boot(){') +
            '\nreturn {fetchIncarnation, veilUp};';

// ---- pictures: (x, y) -> [r, g, b]
const BLACK = [0, 0, 0], GREY = [34, 34, 34], BLUE = [0, 59, 130], WHITE = [255, 255, 255];
const flat = (c) => (w, h) => Object.assign(() => c, {w, h});
const box = (x, y, l, t, w, h) => x >= l && x < l + w && y >= t && y < t + h;
const text = (x, y, l, t, w, h) => box(x, y, l, t, w, h) && x % 4 < 2;
const desktop = (bg, bar) => (w, h) => Object.assign((x, y) =>
  text(x, y, w / 2 - 50, 10, 100, 12) || box(x, y, w - 60, 8, 15, 15) ||
  box(x, y, w - 32, 8, 15, 15) || box(x, y, 15, 12, 29, 8) ? WHITE
    : box(x, y, w - 113, 3, 34, 26) ? [222, 74, 23]
    : box(x, y, 17, 45, 33, 40) || box(x, y, 108, 48, 52, 52) ? [90, 160, 230]
    : box(x, y, 16, 111, 34, 40) || box(x, y, 110, 170, 47, 53) ? [45, 194, 110]
    : text(x, y, 113, 109, 42, 12) || text(x, y, 114, 233, 40, 12) ? WHITE
    : y < 32 || x < 67 ? bar : bg, {w, h});
const bare = (w, h) => Object.assign((x, y) =>       // a black desktop, its bar's text only
  text(x, y, w / 2 - 50, 10, 100, 12) || box(x, y, w - 32, 8, 15, 15) ? WHITE : BLACK, {w, h});
const noise = (w, h) => Object.assign((x, y) => {
  const v = (Math.imul(x * 7919 + y * 104729, 2654435761) >>> 16);
  return [v % 7, (v >> 3) % 7, (v >> 6) % 7];
}, {w, h});
const pointer = (n) => (w, h) => Object.assign((x, y) =>
  x >= w / 2 && y >= h / 2 && x - w / 2 <= (y - h / 2) * 0.7 && y - h / 2 < n ? WHITE : BLACK, {w, h});

const scaled = new Map();
function scale(px, W, H) {
  const key = W + 'x' + H;
  if (!scaled.has(px)) scaled.set(px, {});
  if (scaled.get(px)[key]) return scaled.get(px)[key];
  const d = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = Math.max(0, (i + .5) * px.w / W - .5), y = Math.max(0, (j + .5) * px.h / H - .5);
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const x1 = Math.min(x0 + 1, px.w - 1), y1 = Math.min(y0 + 1, px.h - 1);
    const a = px(x0, y0), b = px(x1, y0), c = px(x0, y1), e = px(x1, y1);
    for (let k = 0; k < 3; k++)
      d[(j * W + i) * 4 + k] = (a[k] * (1 - fx) + b[k] * fx) * (1 - fy) + (c[k] * (1 - fx) + e[k] * fx) * fy;
  }
  return (scaled.get(px)[key] = d);
}

// ---- one page load. age: of the desktop, ms; null: no such file; 'undated': no
// dates on the answer. picture(ms) is what the stream shows; video: with the client's
// <video>, still empty, over the canvas. Returns, per second,
// '' or the card's title.
async function load({age, picture, late = 0, seconds, video = false}) {
  let now = 1.8e12, id = 0;
  const start = now, timers = new Map();
  const at = (f, ms, every) => { timers.set(++id, {f, due: now + ms, every}); return id; };
  const el = (text) => ({hidden: true, textContent: text, classList: {add() {}, remove() {}}});
  const els = {
    'hdw4s-starting': el(''), 'hdw4s-starting-title': el('Your desktop is starting'),
    'hdw4s-starting-note': el(''), 'hdw4s-starting-act': el(''),
    videoCanvas: {offsetWidth: 1, offsetHeight: 1,
                  get width() { return picture(now - start).w; },
                  get height() { return picture(now - start).h; }},
  };
  if (video) els.videoStream = {tagName: 'VIDEO', offsetWidth: 1, offsetHeight: 1,
                                width: 0, height: 0, videoWidth: 0, videoHeight: 0};
  const document = {
    visibilityState: 'visible', hidden: false, getElementById: (i) => els[i] || null,
    createElement: () => ({getContext: () => {
      let d;
      return {drawImage: (s, x, y, w, h) => { d = scale(picture(now - start), w, h); },
              getImageData: () => ({data: d})};
    }}),
  };
  class Clock extends Date { static now() { return now; } }
  const answered = now;
  const answer = age === null ? {ok: false, status: 404}
    : {ok: true, status: 200, text: () => Promise.resolve('token\n'),
       headers: {get: (k) => age === 'undated' ? null
         : new Date(k === 'date' ? answered : answered - age).toUTCString()}};
  const fetch = () => new Promise((yes) => { if (late) at(() => yes(answer), late); else yes(answer); });
  const page = new Function('document', 'window', 'location', 'localStorage', 'getComputedStyle',
    'fetch', 'Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'console',
    'streamPaused', 'ended', SRC)(document, {}, {},
    {getItem: () => null, setItem() {}}, () => ({visibility: 'visible'}), fetch, Clock,
    (f, ms) => at(f, ms), (i) => timers.delete(i), (f, ms) => at(f, ms, ms),
    (i) => timers.delete(i), {log() {}}, () => false, () => {});
  const settle = () => new Promise((r) => setImmediate(r));
  page.fetchIncarnation(() => {});
  page.veilUp();
  await settle();
  const seen = [];
  for (; now < start + seconds * 1000;) {
    now += 100;
    for (const [i, t] of [...timers]) if (timers.has(i) && t.due <= now) {
      if (t.every) t.due += t.every; else timers.delete(i);
      t.f();
    }
    await settle();
    const card = els['hdw4s-starting'].hidden ? '' : els['hdw4s-starting-title'].textContent;
    const s = Math.floor((now - start) / 1000);
    if (s < seconds) seen[s] = seen[s] || card;
  }
  return seen;
}

let failed = 0;
function check(name, cond, seen) {
  if (cond) return console.log('ok   ' + name);
  failed++;
  const up = seen.map((c, i) => c ? i : -1).filter((i) => i >= 0);
  console.log('FAIL ' + name + '  -- card ' + (up.length ? 'up from second ' + up[0] + ' to ' +
    up[up.length - 1] + ' of ' + seen.length : 'never up'));
}
const never = (s) => s.every((c) => !c);
const SIZES = [[1280, 657], [1804, 1112], [2560, 1440]];
const NEW = 3000, OLD = 3 * 3600 * 1000, still = (p) => () => p;

(async () => {
  let s;
  for (const [w, h] of SIZES) {
    const z = ' ' + w + 'x' + h;
    s = await load({age: NEW, picture: still(desktop(BLUE, [19, 19, 19])(w, h)), seconds: 10});
    check('a new, empty desktop gets no card' + z, never(s), s);
    s = await load({age: NEW, picture: still(bare(w, h)), seconds: 10});
    check('nor does a black one with only its bar' + z, never(s), s);
    for (const [name, p] of [['black', flat(BLACK)], ['black with coding noise', noise],
                             ['black with a pointer', pointer(48)], ['dark grey', flat(GREY)]]) {
      s = await load({age: NEW, picture: still(p(w, h)), seconds: 10});
      check('a new desktop that is ' + name + ' gets the card' + z, !s[1] && s.slice(2).every(Boolean), s);
    }
    for (const [name, c] of [['black', BLACK], ['dark grey', GREY], ['blue', BLUE], ['white', WHITE]]) {
      s = await load({age: OLD, picture: still(flat(c)(w, h)), seconds: 240});
      check('a running desktop that is all ' + name + ' never gets it' + z, never(s), s);
    }
  }
  const [w, h] = SIZES[1], black = flat(BLACK)(w, h), full = desktop(BLUE, [19, 19, 19])(w, h);
  s = await load({age: NEW, picture: (ms) => ms < 10000 ? black : full, seconds: 20});
  check('the card goes when a new desktop is painted', s[5] && never(s.slice(11)), s);
  s = await load({age: NEW, picture: still(full), seconds: 10, video: true});
  check('nor does a quiet one under a video still empty', never(s), s);
  s = await load({age: NEW, picture: still(black), seconds: 200});
  check('a new desktop that stays black is said to be late',
        s[100] === 'Your desktop is starting' && s[199] === 'Still waiting for your desktop', s);
  s = await load({age: OLD, late: 4000, picture: still(black), seconds: 60});
  check('a late answer takes the card off a running desktop', never(s.slice(5)), s);
  for (const [name, age] of [['missing', null], ['undated', 'undated'], ['dated in the future', -60000]]) {
    s = await load({age, picture: still(black), seconds: 240});
    check('with the file ' + name + ', a card stays 30 s at most', s[5] && never(s.slice(31)), s);
  }
  process.exit(failed ? 1 : 0);
})();
