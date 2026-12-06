/* UPLIFT card versions: shared engine. Each page sets window.CFG, this file does the rest.
   Sound is synthesised with WebAudio (no files). */
(() => {
const C = window.CFG;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- SOUND ---------------- */
let ac, master, nbuf, soundOn = true;
function ctx() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = .7; master.connect(ac.destination);
    nbuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function tone(f, dur, o = {}) {
  if (!soundOn) return;
  const { type = 'sine', v = .2, a = .005, glide = 0, delay = 0, det = 0, lp = 0, lpGlide = 1 } = o;
  const c = ctx(), t = c.currentTime + delay;
  const osc = c.createOscillator(), g = c.createGain();
  osc.type = type; osc.frequency.setValueAtTime(f, t); osc.detune.value = det;
  if (glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f * glide), t + dur);
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  let out = osc;
  if (lp) {
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(lp, t);
    fl.frequency.exponentialRampToValueAtTime(Math.max(80, lp * lpGlide), t + dur);
    osc.connect(fl); out = fl;
  }
  out.connect(g); g.connect(master); osc.start(t); osc.stop(t + dur + .05);
}
function noise(dur, o = {}) {
  if (!soundOn) return;
  const { f = 2000, q = 1, type = 'bandpass', v = .2, delay = 0, sweep = 1, a = .003 } = o;
  const c = ctx(), t = c.currentTime + delay;
  const s = c.createBufferSource(); s.buffer = nbuf; s.loop = true;
  const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  if (sweep !== 1) fl.frequency.exponentialRampToValueAtTime(Math.max(60, f * sweep), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(master); s.start(t); s.stop(t + dur + .05);
}
const INST = {
  glass: (f, t, v) => { tone(f, 1.6, { v: v * .8, a: .004, delay: t }); tone(f * 2.76, .9, { v: v * .22, delay: t }); },
  wood: (f, t, v) => { tone(f, .2, { type: 'triangle', v: v * 1.1, a: .002, glide: .7, delay: t }); noise(.04, { f: f * 3, q: 6, v: v * .5, delay: t }); },
  tape: (f, t, v) => { tone(f, .55, { type: 'sawtooth', v: v * .3, a: .03, glide: .93, delay: t, lp: 1300, lpGlide: .5 }); },
  marimba: (f, t, v) => { tone(f, .55, { v, a: .003, delay: t }); tone(f * 4, .12, { v: v * .3, delay: t }); },
  synth: (f, t, v) => { [-9, 9].forEach(d => tone(f, .4, { type: 'square', v: v * .2, a: .01, det: d, delay: t, lp: 2400, lpGlide: .3 })); },
  click: (f, t, v) => { noise(.025, { f: 5200, type: 'highpass', v: v * .8, delay: t }); tone(f * 2, .06, { type: 'square', v: v * .12, delay: t }); },
  harp: (f, t, v) => { tone(f, 1.5, { type: 'triangle', v, a: .002, delay: t }); tone(f * 2, .7, { v: v * .3, delay: t }); },
  drum: (f, t, v) => { tone(f * .5, .32, { v: v * 1.3, a: .002, glide: .45, delay: t }); noise(.08, { f: 900, q: .8, v: v * .35, delay: t }); },
  bell: (f, t, v) => { [1, 2.4, 3, 5.4].forEach((m, j) => tone(f * m, 2.4 / (j + 1), { v: v * .5 / (j + 1), delay: t })); },
  pluck: (f, t, v) => { tone(f, .5, { type: 'sawtooth', v: v * .45, a: .002, delay: t, lp: f * 6, lpGlide: .15 }); },
};
function fx(kind, open) {
  switch (kind) {
    case 'shimmer': noise(.6, { f: open ? 3000 : 8000, type: 'bandpass', q: 3, v: .1, sweep: open ? 2.4 : .3 }); break;
    case 'whoosh': noise(.5, { f: open ? 500 : 1800, q: .8, v: .16, sweep: open ? 4 : .25, a: .12 }); break;
    case 'thud': tone(open ? 110 : 80, .35, { v: .5, a: .003, glide: .4 }); noise(.1, { f: 300, q: .7, v: .2 }); break;
    case 'zip': tone(open ? 180 : 1400, .38, { type: 'sawtooth', v: .12, glide: open ? 7 : .12, lp: 3000 }); break;
    case 'paper': noise(.22, { f: 1900, q: .6, v: .2, a: .02, sweep: open ? 1.6 : .6 }); break;
    case 'rev': noise(.5, { f: 1200, q: 1.2, v: .16, a: .4, sweep: open ? 3 : .3 }); break;
    case 'tick': for (let i = 0; i < 7; i++) noise(.02, { f: 3800, type: 'highpass', v: .12, delay: i * .05 }); break;
    case 'snap': noise(.04, { f: 4200, type: 'highpass', v: .35 }); tone(open ? 900 : 600, .07, { type: 'square', v: .06 }); break;
    case 'sweep': tone(open ? 260 : 1900, .5, { v: .12, glide: open ? 7 : .14 }); break;
  }
}

/* ---------------- STATE ---------------- */
const FLIPS = {
  y:     { f: 'rotateY(180deg)', b: 'rotateY(180deg)', o: '50% 50%', e: 'cubic-bezier(.4,.1,.2,1)', d: 760 },
  x:     { f: 'rotateX(180deg)', b: 'rotateX(180deg)', o: '50% 50%', e: 'cubic-bezier(.5,0,.2,1)', d: 780 },
  roll:  { f: 'rotateZ(360deg) rotateY(180deg)', b: 'rotateY(180deg)', o: '50% 50%', e: 'cubic-bezier(.4,.1,.2,1)', d: 900 },
  hinge: { f: 'translateX(var(--cw)) rotateY(-180deg)', b: 'rotateY(180deg)', o: '0% 50%', e: 'cubic-bezier(.5,.1,.2,1)', d: 860 },
  spin:  { f: 'rotateY(540deg)', b: 'rotateY(180deg)', o: '50% 50%', e: 'cubic-bezier(.3,.1,.1,1)', d: 1100 },
  diag:  { f: 'rotate3d(1,1,0,180deg)', b: 'rotate3d(1,1,0,180deg)', o: '50% 50%', e: 'cubic-bezier(.4,.1,.2,1)', d: 820 },
  drop:  { f: 'rotateY(180deg)', b: 'rotateY(180deg)', o: '50% 50%', e: 'cubic-bezier(.3,1.9,.5,.9)', d: 950 },
  zoom:  { f: 'rotateY(180deg) scale(1.1)', b: 'rotateY(180deg)', o: '50% 50%', e: 'cubic-bezier(.2,.9,.3,1)', d: 700 },
  swing: { f: 'translateY(var(--ch)) rotateX(-180deg)', b: 'rotateX(180deg)', o: '50% 0%', e: 'cubic-bezier(.3,1.4,.5,1)', d: 950 },
  z:     { f: 'rotateY(180deg) rotateZ(-5deg) scale(1.03)', b: 'rotateY(180deg)', o: '50% 50%', e: 'cubic-bezier(.4,.1,.2,1)', d: 760 },
};
const FL = FLIPS[C.flip] || FLIPS.y;

const LAY = {
  fan:  (i, H, g) => ({ x: (i - 2) * g * .92, y: H * .80 + Math.abs(i - 2) * 10, r: (i - 2) * 10, s: 1 }),
  row:  (i, H, g) => ({ x: (i - 2) * g, y: H * .80, r: 0, s: 1 }),
  pent: (i, H, g) => { const t = i < 3, k = t ? i - 1 : i - 3.5; return { x: k * g * 1.12, y: H * .80 + (t ? -46 : 46), r: 0, s: 1 }; },
  arc:  (i, H, g) => { const a = (-60 + i * 30) * Math.PI / 180; return { x: Math.sin(a) * g * 2.35, y: H * .875 - Math.cos(a) * g * 1.15, r: (-60 + i * 30) / 3, s: 1 }; },
  wave: (i, H, g) => ({ x: (i - 2) * g, y: H * .80 + Math.sin(i * 1.4) * 24, r: 0, s: 1 }),
};
const REV = {
  fan:     { lay: 'fan',  from: (i, p) => ({ x: 0, y: p.cy, r: 0, s: .3, o: 0 }), ease: 'cubic-bezier(.3,1.4,.5,1)', st: 60, d: 620 },
  drop:    { lay: 'wave', from: (i, p) => ({ x: (i - 2) * p.g, y: -120, r: (i % 2 ? 1 : -1) * 90, s: 1, o: 0 }), ease: 'cubic-bezier(.3,1.7,.5,1)', st: 110, d: 800 },
  zip:     { lay: 'row',  from: (i, p) => ({ x: -p.W, y: p.H * .80, r: 0, s: 1, o: 0 }), ease: 'cubic-bezier(.2,.9,.2,1)', st: 70, d: 520 },
  cascade: { lay: 'row',  from: (i, p) => ({ x: (i - 2) * p.g, y: -100, r: 0, s: 1, o: 0 }), ease: 'cubic-bezier(.34,1.3,.5,1)', st: 90, d: 700 },
  ripple:  { lay: 'row',  from: (i, p) => ({ x: (i - 2) * p.g, y: p.H * .80, r: 0, s: 0, o: 0 }), ease: 'cubic-bezier(.3,1.6,.5,1)', st: 100, d: 600, ripple: true },
  burst:   { lay: 'pent', from: (i, p) => ({ x: 0, y: p.cy, r: 0, s: .05, o: 0 }), ease: 'cubic-bezier(.2,1.6,.4,1)', st: 40, d: 700 },
  slide:   { lay: 'row',  from: (i, p) => ({ x: (i % 2 ? 1 : -1) * (p.W * .7), y: p.H * .80, r: (i % 2 ? 1 : -1) * 40, s: 1, o: 0 }), ease: 'cubic-bezier(.2,1,.3,1)', st: 80, d: 650 },
  wave:    { lay: 'wave', from: (i, p) => ({ x: (i - 2) * p.g, y: p.H + 110, r: 0, s: 1, o: 0 }), ease: 'cubic-bezier(.3,1.4,.5,1)', st: 90, d: 750, fl: true },
  spiral:  { lay: 'pent', from: (i, p) => ({ x: 0, y: p.cy, r: 720, s: .1, o: 0 }), ease: 'cubic-bezier(.2,.9,.3,1)', st: 100, d: 1000 },
  orbit:   { lay: 'arc',  from: (i, p) => ({ x: Math.cos(i * 1.26) * 160, y: p.cy + Math.sin(i * 1.26) * 160, r: -200, s: .2, o: 0 }), ease: 'cubic-bezier(.25,1,.4,1)', st: 90, d: 900 },
};
const R = REV[C.reveal] || REV.fan;

let cur = 0, open = false, modeI = 0, selChip = -1, moved = false, edit = false, motionOn = false, snapOn = true, UID = 0;
const mkCat = (c, k) => ({ ...JSON.parse(JSON.stringify(c)), k, uid: ++UID, col: null, hsv: null, xf: { x: 0, y: 0, s: 1, r: 0, ax: 50, ay: 50 } });
let cats = window.CFG.cats.map(mkCat), undoS = [], redoS = [], clip = [];
const dim = {};

/* ---------------- ART ---------------- */
const poly = (cx, cy, r, n, rot = 0) => Array.from({ length: n }, (_, i) => { const a = (rot + i * 360 / n - 90) * Math.PI / 180; return (cx + r * Math.cos(a)).toFixed(1) + ',' + (cy + r * Math.sin(a)).toFixed(1); }).join(' ');
const WM = (size, extra = '') => `<text x="130" y="${105 + size * .08}" text-anchor="middle" font-family="'Playfair Display',Georgia,serif" font-weight="900" font-size="${size}" ${extra}>UPLIFT</text>`;
const rnd = (k, j) => { const x = Math.sin((k + 1) * 91.7 + j * 17.3) * 10000; return x - Math.floor(x); };
const ART = (() => {
  const g = (inner, extra = '') => `<g class="drift" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${inner}</g>`;
  const star = (cx, cy, R, r, n) => Array.from({ length: n * 2 }, (_, i) => { const a = (i * 180 / n - 90) * Math.PI / 180, d = i % 2 ? r : R; return (cx + d * Math.cos(a)).toFixed(1) + ',' + (cy + d * Math.sin(a)).toFixed(1); }).join(' ');
  const spiral = () => 'M' + Array.from({ length: 70 }, (_, i) => { const a = i * .28, d = 4 + i * .8; return (130 + d * Math.cos(a)).toFixed(1) + ' ' + (95 + d * Math.sin(a)).toFixed(1); }).join('L');
  const lines = (pts, dots = true) => g(`<polyline stroke-width="1.2" stroke-opacity=".6" points="${pts.map(p => p.join(',')).join(' ')}"/>`) + (dots ? pts.map((p, j) => `<circle class="tw" style="animation-delay:${j * .3}s" cx="${p[0]}" cy="${p[1]}" r="${j % 2 ? 3 : 4.5}" fill="currentColor"/>`).join('') : '');
  const T = {
    geometry: [
      g('<circle cx="130" cy="95" r="56"/>'),
      g('<polygon points="130,38 188,138 72,138"/>'),
      g(`<path d="${spiral()}"/>`),
      g([-60, -30, 0, 30, 60].map(a => `<ellipse cx="130" cy="78" rx="13" ry="38" transform="rotate(${a} 130 125)"/>`).join('')),
      g('<rect x="75" y="40" width="110" height="110"/><path d="M111.7 40V150M148.3 40V150M75 76.7H185M75 113.3H185"/>'),
    ],
    baubles: [
      g('<circle cx="130" cy="112" r="42"/><rect x="120" y="58" width="20" height="12"/><path d="M130 58V18M100 112q30 -22 60 0"/>'),
      g(`<polygon points="${star(130, 98, 58, 25, 5)}"/>`),
      g('<path d="M92 135Q92 62 130 52Q168 62 168 135Z"/><path d="M82 135H178M122 148a8 8 0 0 0 16 0M130 52V40"/>'),
      g('<path d="M130 38V152M76.8 66.5L183.2 123.5M76.8 123.5L183.2 66.5"/><path d="M118 48L130 58L142 48M118 142L130 132L142 142"/>'),
      g('<path d="M130 95C100 55 70 70 85 100C100 125 125 105 130 95C135 105 160 125 175 100C190 70 160 55 130 95Z"/><path d="M130 95L108 150M130 95L152 150"/>'),
    ],
    racing: [
      g('<circle cx="130" cy="95" r="54"/><circle cx="130" cy="95" r="14"/><path d="M130 41V81M130 109V149M76 95H116M144 95H184M92 57L120 85M140 105L168 133M168 57L140 85M120 105L92 133"/>'),
      g('<path d="M85 30V160"/>' + Array.from({ length: 12 }, (_, i) => `<rect x="${85 + (i % 4) * 24}" y="${40 + Math.floor(i / 4) * 24}" width="24" height="24" fill="currentColor" stroke="none" opacity="${(i + Math.floor(i / 4)) % 2 ? 1 : .12}"/>`).join('')),
      g('<path stroke-width="9" d="M80 145L140 45M112 145L172 45M144 145L204 45"/>'),
      g('<path d="M75 55L120 95L75 135M115 55L160 95L115 135M155 55L200 95L155 135"/>'),
      g('<path stroke-width="8" d="M112 72L140 52V140"/><path d="M105 148H175"/>'),
    ],
    fineline: [
      g('<path d="M60 160C90 120 110 80 190 35"/>' + Array.from({ length: 7 }, (_, i) => { const t = (i + 1) / 8, x = 60 + t * 130, y = 160 - t * 125 - Math.sin(t * 3) * 12; return `<path d="M${x} ${y}q-18 -2 -26 -20M${x} ${y}q16 6 24 -8" stroke-width="1.4"/>`; }).join('')),
      g('<path d="M40 95Q70 45 100 95T160 95T220 95"/>'),
      g('<circle cx="130" cy="95" r="10"/>' + [0, 72, 144, 216, 288].map(a => `<circle cx="130" cy="57" r="19" transform="rotate(${a} 130 95)"/>`).join('')),
      g('<path d="M55 95Q130 30 205 95Q130 160 55 95Z"/><circle cx="130" cy="95" r="20"/><circle cx="130" cy="95" r="6" fill="currentColor"/>'),
      g('<path d="M130 148C58 105 78 48 130 80C182 48 202 105 130 148Z"/>'),
    ],
    care: [
      g('<path d="M130 36C98 84 92 108 130 144C168 108 162 84 130 36Z"/>'),
      g('<path d="M78 138C78 72 130 44 188 54C188 112 142 144 78 138Z"/><path d="M78 138L150 82"/>'),
      g('<circle cx="130" cy="95" r="28"/>' + Array.from({ length: 8 }, (_, i) => `<path d="M130 45V58" transform="rotate(${i * 45} 130 95)"/>`).join('')),
      g('<rect x="75" y="70" width="110" height="50" rx="25" transform="rotate(-30 130 95)"/><rect x="112" y="82" width="36" height="26" rx="4" transform="rotate(-30 130 95)"/>'),
      g('<circle cx="130" cy="95" r="52"/><path d="M104 97L124 117L158 76"/>'),
    ],
    flash: [
      g('<path d="M130 32L143 82L192 95L143 108L130 158L117 108L68 95L117 82Z"/>'),
      g('<path d="M142 34L94 106H128L116 156L168 82H134Z"/>'),
      g('<path d="M122 42L130 26L138 42V104H122Z"/><path d="M104 104H156M130 104V150M122 150H138"/>'),
      g('<path d="M130 95C92 38 56 58 70 100C80 126 112 122 130 95C148 122 180 126 190 100C204 58 168 38 130 95Z"/><path d="M130 95V140M122 62Q116 44 100 38M138 62Q144 44 160 38"/>'),
      g('<path d="M130 36L186 95L130 154L74 95Z"/><path d="M130 66L158 95L130 124L102 95Z"/>'),
    ],
    artist: [
      g('<path d="M130 34L166 100L130 152L94 100Z"/><path d="M130 88V152"/><circle cx="130" cy="100" r="7"/>'),
      g('<path d="M55 100Q130 35 205 100Q130 165 55 100Z"/><circle cx="130" cy="100" r="20"/><circle cx="130" cy="100" r="6" fill="currentColor"/><path d="M96 56L88 42M130 46V30M164 56L172 42"/>'),
      g('<path stroke-width="9" d="M58 132Q110 56 150 96T208 62"/>'),
      g('<path d="M52 112C66 58 86 58 86 100S102 134 116 92 132 70 142 104 166 124 208 80"/>'),
      g('<path d="M70 146L184 52"/><circle cx="192" cy="45" r="9"/><path d="M62 154L70 146"/>'),
    ],
    studio: [
      g('<path d="M86 150V88A44 44 0 0 1 174 88V150Z"/><path d="M60 150H200"/><circle cx="154" cy="112" r="4" fill="currentColor"/>'),
      g('<circle cx="130" cy="95" r="54"/><path d="M130 95V58M130 95L156 110"/><circle cx="130" cy="95" r="3" fill="currentColor"/>'),
      g('<path d="M104 54H156L172 104H88Z"/><path d="M130 104V146M104 146H156"/>'),
      g('<circle cx="88" cy="95" r="22"/><circle cx="88" cy="95" r="6"/><path d="M110 95H200M178 95V120M196 95V112"/>'),
      g('<path d="M100 40V150M100 100H168V150M168 100V150"/><path d="M100 100H168"/>'),
    ],
    moon: [
      g('<circle cx="130" cy="95" r="50"/>'),
      g('<path d="M152 45A50 50 0 1 0 152 145A38 50 0 0 1 152 45Z" fill="currentColor"/>'),
      g('<circle cx="130" cy="95" r="50"/><path d="M130 45A50 50 0 0 1 130 145Z" fill="currentColor"/>'),
      g('<circle cx="130" cy="95" r="50"/><path d="M130 45A50 50 0 1 1 130 145A22 50 0 0 1 130 45Z" fill="currentColor"/>'),
      g('<circle cx="130" cy="95" r="50" fill="currentColor"/>'),
    ],
    stars: [
      lines([[70, 130], [100, 80], [140, 95], [175, 50], [200, 110]]),
      lines([[80, 60], [110, 125], [150, 70], [178, 128], [205, 62]]),
      lines([[55, 70], [92, 82], [126, 98], [152, 86], [162, 124], [204, 128], [198, 76]]),
      lines([[130, 38], [88, 100], [130, 152], [172, 100], [130, 38]]),
      lines([[50, 125], [92, 98], [132, 108], [172, 70], [212, 86]]),
    ],
  };
  const out = {}; for (const k in T) out[k] = (i) => T[k][i % 5];
  return out;
})();
const GLYPH = (i, k) => {
  const n = [3, 4, 5, 6, 8][(i + k) % 5];
  return `<svg viewBox="-16 -16 32 32"><polygon points="${poly(0, 0, 13, n, 0)}"/><circle r="${3 + i}" /></svg>`;
};

/* ---------------- DOM ---------------- */
const logo = '<span class="logo">UPLIFT<i></i><i></i></span>';
const ICON = '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path class="w" d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const pad = n => String(n).padStart(2, '0');
const IC = {
  undo: '<svg viewBox="0 0 24 24"><path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -6)"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M15 7l5 5-5 5"/><path d="M20 12H10a6 6 0 0 0 0 12" transform="translate(0 -6)"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="1.5"/><circle cx="5" cy="5" r="1.8"/><circle cx="19" cy="19" r="1.8"/><circle cx="19" cy="5" r="1.8"/><circle cx="5" cy="19" r="1.8"/></svg>',
  clip: '<svg viewBox="0 0 24 24"><rect x="8" y="3" width="12" height="15" rx="2"/><path d="M16 21H6a2 2 0 0 1-2-2V8"/></svg>',
  tilt: '<svg viewBox="0 0 24 24"><rect x="8" y="3" width="8" height="16" rx="2" transform="rotate(18 12 11)"/><path d="M5 21q7 2 14 0"/></svg>',
};
$('#app').innerHTML = `
<header>${logo}<div class="hr"><span>${C.id} · ${C.name}</span><button class="snd" id="snd" aria-label="Sound on or off" aria-pressed="true">${ICON}</button></div></header>
<main class="stage" id="stage" aria-label="${C.name} cards">
<div id="chips"></div>
<div id="etools" hidden><button id="tSnap" aria-pressed="true">Snap on</button><button id="tReset">Reset card</button><button id="tPivot">Reset pivot</button></div>
<div id="help" hidden><b>Edit mode</b><span>Drag to move · pinch to scale and rotate</span><span>Drag the dot to move the pivot</span><span>2-finger tap undo · 3-finger tap redo</span><span>3-finger swipe down: cut, copy, paste</span></div>
<div id="cp" class="sheet" hidden><button data-a="cut">Cut</button><button data-a="copy">Copy</button><button data-a="all">Copy all</button><button data-a="paste">Paste</button><button data-a="dup">Duplicate</button></div>
</main>
<div id="cpick" class="sheet" hidden><div class="wheel" id="wheel"><canvas id="wc" width="360" height="360"></canvas><div class="wv" id="wv"></div><i class="ret" id="ret"></i></div><div class="vrow"><input type="range" id="val" min="0" max="100" value="100" aria-label="Brightness"><button id="colReset">Reset</button></div><div class="hex" id="hex"></div></div>
<div class="dock"><div id="say" aria-live="polite"></div><div class="dots" id="dots"></div>
<div class="tools"><button class="bub" id="bubble" aria-label="Card colour"><i></i></button><button id="tUndo" aria-label="Undo">${IC.undo}</button><button id="tRedo" aria-label="Redo">${IC.redo}</button><button id="tEdit" aria-label="Edit mode" aria-pressed="false">${IC.edit}</button><button id="tClip" aria-label="Cut, copy, paste">${IC.clip}</button><button id="tMotion" aria-label="Motion nudge" aria-pressed="false">${IC.tilt}</button></div>
<div class="modes" id="modes">${C.modes.map(m => `<button>${m.n}</button>`).join('')}</div></div>`;

const stage = $('#stage'), chipsBox = $('#chips'), say = $('#say');
let cards = [];
document.body.classList.add('amb-' + C.amb);
const cardHTML = (c, i, intro) => `<div class="card${intro ? ' intro' : ''}" data-i="${i}" style="--i:${i}" role="button" tabindex="0" aria-label="${c.n}. Tap to flip.">
<div class="xf"><div class="lift"><div class="amb"><div class="in" style="--fo:${FL.o};--fd:${FL.d}ms;--fe:${FL.e};--ff:${FL.f};--fb:${FL.b}">
<div class="face front"><div class="top">${logo}<span class="num">${i + 1}</span></div><svg class="art" viewBox="0 0 260 190" aria-hidden="true">${ART[C.art](c.k)}</svg><div class="bot"><div><h2>${c.n}</h2><p>${c.s}</p><b>${c.p}</b></div><span class="act">Active</span></div></div>
<div class="face back"><div class="lines"></div><span class="bn">${i + 1}</span><small>Category ${pad(i + 1)}</small><h3>${c.n}</h3><p>${c.b}</p><div class="more"><em>+5</em><span>more in ${c.n}</span></div></div>
</div></div></div>
<div class="hdl" aria-hidden="true"><i class="fr"></i><i class="hs" data-h="s"></i><i class="hr2" data-h="r"></i><i class="ha" data-h="a"></i></div></div></div>`;
function renderCards(intro, popIdx) {
  $$('.card', stage).forEach(c => c.remove());
  stage.insertAdjacentHTML('afterbegin', cats.map((c, i) => cardHTML(c, i, intro)).join(''));
  cards = $$('.card', stage);
  cards.forEach(bindCard);
  $('#dots').innerHTML = cats.map(c => `<button aria-label="${c.n}"></button>`).join('');
  $$('#dots button').forEach((b, i) => b.onclick = () => go(i));
  if (intro) setTimeout(() => cards.forEach(c => c.classList.remove('intro')), 1400);
  if (popIdx !== undefined && cards[popIdx]) { cards[popIdx].classList.add('pop'); setTimeout(() => cards[popIdx] && cards[popIdx].classList.remove('pop'), 700); }
}

const chips = Array.from({ length: 5 }, (_, i) => { const b = document.createElement('button'); b.className = 'chip'; b.style.setProperty('--i', i); chipsBox.appendChild(b); b.addEventListener('click', e => { e.stopPropagation(); pickChip(i); }); return b; });
function fillChips() {
  const c = cats[cur];
  chips.forEach((b, i) => { b.innerHTML = `<div class="ci">${GLYPH(i, cur)}<span>${c.subs[i]}</span></div><small>${i + 1}</small>`; b.setAttribute('aria-label', c.subs[i]); b.classList.remove('sel'); });
}

/* ---------------- LAYOUT ---------------- */
function measure() {
  const W = stage.clientWidth, H = stage.clientHeight;
  const ch = Math.max(250, Math.min(H * .66, 390, W * .66 / .715)), cw = ch * .715;
  const chw = Math.min(68, W * .165), chh = chw * 1.32;
  root.style.setProperty('--cw', cw + 'px'); root.style.setProperty('--ch', ch + 'px');
  root.style.setProperty('--chw', chw + 'px'); root.style.setProperty('--chh', chh + 'px');
  Object.assign(dim, { W, H, cw, ch, g: chw + 8, cy: H * .34 });
}
function deckState(o) {
  const a = Math.abs(o), cw = dim.cw;
  if (open && o !== 0) return { t: `translate(${o * cw * .4}px,30px) scale(.7)`, op: 0, z: 1, pe: 'none' };
  switch (C.deck) {
    case 'stack': return o < 0 ? { t: `translateX(-125%) rotate(-14deg)`, op: 0, z: 1, pe: 'none' } : { t: `translateY(${-o * 18}px) scale(${1 - o * .06})`, op: o > 3 ? 0 : 1 - o * .14, z: 10 - o };
    case 'fan': return { t: `rotate(${o * 10}deg) translateX(${o * 36}px)`, op: a > 3 ? 0 : 1 - a * .12, z: 10 - a, org: '50% 125%' };
    default: return { t: `translateX(${o * cw * .66}px) translateZ(${-a * 70}px) rotateY(${-o * 14}deg) scale(${1 - .09 * a})`, op: a > 2 ? 0 : 1 - a * .16, z: 10 - a };
  }
}
function layout() {
  cards.forEach((el, i) => {
    const s = deckState(i - cur);
    el.style.transform = s.t; el.style.opacity = edit && i !== cur ? s.op * .25 : s.op; el.style.zIndex = s.z;
    el.style.pointerEvents = edit && i !== cur ? 'none' : (s.pe || 'auto'); el.style.transformOrigin = s.org || '50% 50%';
    el.classList.toggle('cur', i === cur);
    paintCard(el, cats[i]);
    el.setAttribute('aria-pressed', i === cur && open);
    const lf = $('.lift', el);
    if (i === cur && open) { lf.style.setProperty('--ly', (dim.cy - dim.H * .46) + 'px'); lf.style.setProperty('--ls', .8); }
    else { lf.style.setProperty('--ly', '0px'); lf.style.setProperty('--ls', 1); }
    el.classList.toggle('open', i === cur && open);
  });
  $$('#dots button').forEach((b, i) => b.classList.toggle('on', i === cur));
  placeChips(); paintAll();
}
function placeChips() {
  const L = LAY[R.lay], sp = +getComputedStyle(root).getPropertyValue('--sp') || 1;
  const p = { W: dim.W, H: dim.H, g: dim.g, cy: dim.cy };
  chips.forEach((el, i) => {
    const to = L(i, dim.H, dim.g), fr = R.from(i, p), st = open ? to : fr;
    const dist = R.ripple ? Math.abs(i - 2) : i;
    const delay = (open ? (60 + dist * R.st) : (4 - dist) * 25) * sp;
    el.style.transition = `transform ${R.d * sp * (open ? 1 : .55)}ms ${open ? R.ease : 'cubic-bezier(.5,0,.8,.4)'} ${delay}ms, opacity ${260 * sp}ms ${delay}ms`;
    el.style.transform = `translate(${st.x}px,${st.y}px) rotate(${st.r}deg) scale(${st.s})`;
    el.style.opacity = open ? 1 : 0;
    el.style.pointerEvents = open ? 'auto' : 'none';
    el.tabIndex = open ? 0 : -1;
  });
  document.body.classList.toggle('fl', open && !!R.fl);
}

/* ---------------- MUSIC ---------------- */
const M = () => C.modes[modeI];
const freq = (i, oct = 0) => M().root * Math.pow(2, (M().sc[i % 5] + 12 * oct) / 12);
const note = (i, v = .25, delay = 0, oct = 0) => INST[C.inst](freq(i, oct), delay, v);
function vib(n = 8) { try { navigator.vibrate && navigator.vibrate(n); } catch (e) {} }

/* ---------------- ACTIONS ---------------- */
function setSay(t) { say.textContent = t; say.classList.remove('pop'); void say.offsetWidth; say.classList.add('pop'); }
function go(n) {
  if (open || n === cur || n < 0 || n >= cats.length) return;
  const up = n > cur; cur = n; layout(); fillChips();
  note(cur, .28, 0, up ? 0 : -1); note(cur + 2, .15, .07, up ? 0 : -1);
  setSay(`${pad(cur + 1)} · ${cats[cur].n}`); vib(6);
}
function toggle(force) {
  open = force === undefined ? !open : force;
  if (open) fillChips();
  selChip = -1;
  layout();
  fx(C.flipFx, open);
  [0, 2, 4].forEach((k, j) => note(open ? k : 4 - k, .22, j * .07 + .05, 0));
  if (open) for (let i = 0; i < 5; i++) note(i, .09, .4 + (60 + i * R.st) * ((+getComputedStyle(root).getPropertyValue('--sp') || 1)) / 1000, 1);
  setSay(open ? `5 more in ${cats[cur].n}` : `${pad(cur + 1)} · ${cats[cur].n}`);
  vib(open ? 14 : 8);
}
function pickChip(i) {
  selChip = i; chips.forEach((b, j) => b.classList.toggle('sel', j === i));
  note(i, .38, 0, 1); note(i + 2, .14, .08, 1);
  setSay(`${cats[cur].subs[i]} · ${cats[cur].n}`); vib(10);
}
function setMode(i, quiet) {
  modeI = i; const m = M();
  root.style.setProperty('--bg', m.bg); root.style.setProperty('--ink', m.ink);
  root.style.setProperty('--muted', m.ink + '99'); root.style.setProperty('--line', m.ink + '26');
  root.style.setProperty('--sp', reduce ? .3 : (m.sp || 1));
  const tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = m.bg;
  $$('#modes button').forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-pressed', j === i); });
  if (!quiet) { [0, 2, 4].forEach((k, j) => note(k, .2, j * .09)); setSay(`${m.n} mode`); vib(10); layout(); }
}
/* ---------------- COLOUR (Procreate-style disc) ---------------- */
const SW = C.sw;
const hsv2hex = (h, s, v) => { const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
const hex2hsv = hex => { const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return { h, s: mx ? d / mx : 0, v: mx }; };
const inkFor = col => { const r = parseInt(col.slice(1, 3), 16), g = parseInt(col.slice(3, 5), 16), b = parseInt(col.slice(5, 7), 16); return (.299 * r + .587 * g + .114 * b) < 140 ? '#F7F7F5' : '#111'; };
const colOf = c => c.col || SW[M().c];
const wc = $('#wc'), wheel = $('#wheel'), ret = $('#ret'), valEl = $('#val'), cpick = $('#cpick');
(function drawWheel() {
  const n = wc.width, r = n / 2, g = wc.getContext('2d'), img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x - r + .5, dy = y - r + .5, d = Math.hypot(dx, dy) / r; if (d > 1) continue;
    const hex = hsv2hex((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, d, 1), i = (y * n + x) * 4;
    img.data[i] = parseInt(hex.slice(1, 3), 16); img.data[i + 1] = parseInt(hex.slice(3, 5), 16); img.data[i + 2] = parseInt(hex.slice(5, 7), 16);
    img.data[i + 3] = Math.min(255, (1 - d) * r * 255);
  }
  g.putImageData(img, 0, 0);
})();
let HSV = { h: 0, s: 0, v: 1 };
function syncPicker() {
  const c = cats[cur], hv = c.hsv || hex2hsv(colOf(c)); HSV = { ...hv };
  const a = HSV.h * Math.PI / 180;
  ret.style.left = (50 + Math.cos(a) * HSV.s * 50) + '%'; ret.style.top = (50 + Math.sin(a) * HSV.s * 50) + '%';
  valEl.value = Math.round(HSV.v * 100); $('#wv').style.opacity = 1 - HSV.v;
  $('#hex').textContent = colOf(c).toUpperCase();
  valEl.style.background = `linear-gradient(90deg,#000,${hsv2hex(HSV.h, HSV.s, 1)})`;
}
function applyHSV() {
  const c = cats[cur]; c.col = hsv2hex(HSV.h, HSV.s, HSV.v); c.hsv = { ...HSV };
  syncPicker(); paintAll();
}
let wDown = false;
function pickAt(e) {
  const r = wheel.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  HSV.h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360; HSV.s = Math.min(1, Math.hypot(dx, dy) / (r.width / 2));
  applyHSV();
}
wheel.addEventListener('pointerdown', e => { e.preventDefault(); wDown = true; pushH(); wheel.setPointerCapture(e.pointerId); pickAt(e); });
wheel.addEventListener('pointermove', e => { if (wDown) pickAt(e); });
wheel.addEventListener('pointerup', () => { wDown = false; note(Math.floor(HSV.h / 72), .1, 0, 1); });
valEl.addEventListener('pointerdown', () => pushH());
valEl.addEventListener('input', () => { HSV.v = valEl.value / 100; applyHSV(); });
$('#colReset').onclick = () => { pushH(); cats[cur].col = null; cats[cur].hsv = null; syncPicker(); paintAll(); };
function paintAll() {
  if (cards[cur]) paintCard(cards[cur], cats[cur]);
  const col = colOf(cats[cur]);
  chipsBox.style.setProperty('--card', col); chipsBox.style.setProperty('--cardink', inkFor(col));
  $('#bubble').style.setProperty('--bc', col);
  $('#tUndo').classList.toggle('dis', !undoS.length); $('#tRedo').classList.toggle('dis', !redoS.length);
}

/* ---------------- HISTORY, CLIPBOARD ---------------- */
const snapState = () => JSON.stringify({ cats, cur });
const clone = o => JSON.parse(JSON.stringify(o));
function pushH() { undoS.push(snapState()); if (undoS.length > 80) undoS.shift(); redoS = []; paintAll(); }
function smooth() { stage.classList.add('smooth'); clearTimeout(smooth.t); smooth.t = setTimeout(() => stage.classList.remove('smooth'), 450); }
function restore(js) {
  const o = JSON.parse(js); if (open) { open = false; }
  const same = o.cats.length === cats.length && o.cats.every((c, i) => c.uid === cats[i].uid);
  cats = o.cats; cur = Math.min(o.cur, cats.length - 1);
  if (same) smooth(); else renderCards(false);
  fillChips(); layout();
}
function undo() {
  if (!undoS.length) { setSay('Nothing to undo'); return false; }
  redoS.push(snapState()); restore(undoS.pop()); setSay('Undo'); note(2, .18); note(0, .18, .07); vib(8); return true;
}
function redo() {
  if (!redoS.length) { setSay('Nothing to redo'); return false; }
  undoS.push(snapState()); restore(redoS.pop()); setSay('Redo'); note(0, .18); note(2, .18, .07); vib(8); return true;
}
function doCopy(all) { clip = (all ? cats : [cats[cur]]).map(clone); setSay(all ? `Copied all (${clip.length})` : 'Copied'); note(1, .2); INST.click(1500, 0, .4); }
function doCut() {
  if (cats.length < 2) { setSay("Can't cut the last card"); return; }
  if (open) toggle(false);
  pushH(); clip = [clone(cats[cur])]; cats.splice(cur, 1); cur = Math.min(cur, cats.length - 1);
  renderCards(false); fillChips(); layout(); setSay('Cut'); note(3, .2); noise(.12, { f: 3500, type: 'highpass', v: .2 });
}
function doPaste() {
  if (!clip.length) { setSay('Clipboard is empty'); return; }
  if (cats.length + clip.length > 12) { setSay('Deck is full (12)'); return; }
  if (open) toggle(false);
  pushH(); const add = clip.map(c => ({ ...clone(c), uid: ++UID })); cats.splice(cur + 1, 0, ...add); cur += 1;
  renderCards(false, cur); fillChips(); layout(); setSay(`Pasted ${add.length > 1 ? add.length + ' cards' : ''}`.trim()); note(4, .22); note(2, .15, .06);
}
const doDup = () => { doCopy(false); doPaste(); setSay('Duplicated'); };
const cpMenu = $('#cp');
function openCP(x, y) { cpMenu.hidden = false; cpick.hidden = true; vib(12); note(0, .12); }
$$('#cp button').forEach(b => b.addEventListener('click', e => {
  e.stopPropagation(); const a = b.dataset.a; cpMenu.hidden = true;
  ({ cut: doCut, copy: () => doCopy(false), all: () => doCopy(true), paste: doPaste, dup: doDup })[a]();
}));

/* ---------------- EDIT: move, scale, rotate, pivot ---------------- */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const xfOf = () => cats[cur].xf;
function paintCard(el, c) {
  const x = c.xf, col = colOf(c);
  const st = el.style;
  st.setProperty('--x', x.x + 'px'); st.setProperty('--y', x.y + 'px'); st.setProperty('--r', x.r + 'deg'); st.setProperty('--s', x.s);
  st.setProperty('--ax', x.ax + '%'); st.setProperty('--ay', x.ay + '%'); st.setProperty('--inv', 1 / x.s);
  st.setProperty('--card', col); st.setProperty('--cardink', inkFor(col));
}
function setAnchor(x, nax, nay) {
  const dx = (nax - x.ax) / 100 * dim.cw, dy = (nay - x.ay) / 100 * dim.ch, a = x.r * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  x.x += -dx + x.s * (c * dx - s * dy); x.y += -dy + x.s * (s * dx + c * dy); x.ax = nax; x.ay = nay;
}
const snapR = r => { if (!snapOn) return r; const k = Math.round(r / 15) * 15; return Math.abs(r - k) < 3.5 ? k : r; };
const snapS = s => (snapOn && Math.abs(s - 1) < .035) ? 1 : s;
const snapP = v => (snapOn && Math.abs(v) < 7) ? 0 : v;
function setEdit(on) {
  if (on && open) toggle(false);
  edit = on; document.body.classList.toggle('edit', on);
  $('#etools').hidden = !on; $('#tEdit').classList.toggle('on', on); $('#tEdit').setAttribute('aria-pressed', on);
  $$('.lift').forEach(l => { l.style.setProperty('--tx', '0deg'); l.style.setProperty('--ty', '0deg'); });
  clearTimeout(setEdit.t); $('#help').hidden = !on;
  if (on) setEdit.t = setTimeout(() => $('#help').hidden = true, 7000);
  setSay(on ? 'Edit mode' : 'View mode'); note(on ? 2 : 0, .2); note(on ? 4 : 2, .14, .07); vib(10); layout();
}
$('#tEdit').onclick = () => setEdit(!edit);
$('#tSnap').onclick = e => { snapOn = !snapOn; e.currentTarget.textContent = snapOn ? 'Snap on' : 'Snap off'; e.currentTarget.setAttribute('aria-pressed', snapOn); INST.click(1500, 0, .4); };
$('#tReset').onclick = () => { pushH(); cats[cur].xf = { x: 0, y: 0, s: 1, r: 0, ax: 50, ay: 50 }; smooth(); layout(); setSay('Card reset'); note(0, .2); };
$('#tPivot').onclick = () => { pushH(); setAnchor(xfOf(), 50, 50); smooth(); paintAll(); setSay('Pivot centred'); INST.click(1500, 0, .4); };
$('#tUndo').onclick = undo; $('#tRedo').onclick = redo;
$('#tClip').onclick = e => { e.stopPropagation(); cpMenu.hidden = !cpMenu.hidden; cpick.hidden = true; };

/* handles */
let D = null;
const ancCentre = () => { const r = cards[cur].querySelector('.ha').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
document.addEventListener('pointerdown', e => {
  const h = e.target.closest && e.target.closest('.hdl [data-h]'); if (!h || !edit) return;
  e.preventDefault(); e.stopPropagation(); ctx();
  const ac = ancCentre(); D = { t: h.dataset.h, id: e.pointerId, x: e.clientX, y: e.clientY, x0: { ...xfOf() }, ac, a0: Math.atan2(e.clientY - ac.y, e.clientX - ac.x), d0: Math.hypot(e.clientX - ac.x, e.clientY - ac.y) || 1 };
  pushH(); document.body.classList.add('drag');
}, true);
addEventListener('pointermove', e => {
  if (!D || e.pointerId !== D.id) return;
  const x = xfOf();
  if (D.t === 'r') x.r = snapR(D.x0.r + (Math.atan2(e.clientY - D.ac.y, e.clientX - D.ac.x) - D.a0) * 180 / Math.PI);
  else if (D.t === 's') x.s = snapS(clamp(D.x0.s * Math.hypot(e.clientX - D.ac.x, e.clientY - D.ac.y) / D.d0, .3, 3));
  else {
    const dx = e.clientX - D.x, dy = e.clientY - D.y, a = D.x0.r * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const lx = (dx * c + dy * s) / D.x0.s, ly = (-dx * s + dy * c) / D.x0.s, t = { ...D.x0 };
    setAnchor(t, clamp(D.x0.ax + lx / dim.cw * 100, -20, 120), clamp(D.x0.ay + ly / dim.ch * 100, -20, 120));
    Object.assign(x, t);
  }
  paintAll();
});
const endD = e => { if (D && e.pointerId === D.id) { D = null; document.body.classList.remove('drag'); note(1, .1, 0, 1); } };
addEventListener('pointerup', endD); addEventListener('pointercancel', endD);

/* ---------------- GESTURES (Procreate-style) ---------------- */
const P = new Map(); let G = null;
const mid = ps => ({ x: ps.reduce((a, p) => a + p.x, 0) / ps.length, y: ps.reduce((a, p) => a + p.y, 0) / ps.length });
function closePops() { cpMenu.hidden = true; cpick.hidden = true; }
document.addEventListener('pointerdown', e => { if (!e.target.closest(".sheet") && !e.target.closest('.tools') && !e.target.closest('#cp')) closePops(); });
stage.addEventListener('pointerdown', e => {
  if (e.target.closest('.chip') || e.target.closest('#etools') || e.target.closest('.hdl [data-h]') || e.target.closest('#cp')) return;
  P.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
  if (P.size === 1) G = { t0: performance.now(), max: 1, moved: false, pre: false, onCard: !!e.target.closest('.card.cur'), sw3: false, hold: 0, held: false, raw: null, base: null };
  G.max = Math.max(G.max, P.size); G.base = null;
  if (P.size === 2) { clearTimeout(G.hold); G.hold = setTimeout(() => { if (G.moved || P.size !== 2) return; G.held = true; undo(); G.rep = setInterval(() => { if (!undo()) clearInterval(G.rep); }, 170); }, 480); }
  if (P.size === 3) { clearTimeout(G.hold); }
});
addEventListener('pointermove', e => {
  const p = P.get(e.pointerId); if (!p || !G) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  const tot = Math.hypot(p.x - p.x0, p.y - p.y0);
  if (tot > 10 && !G.moved) { G.moved = true; clearTimeout(G.hold); }
  const ps = [...P.values()];
  if (ps.length === 3 && !G.sw3 && ps.every(q => q.y - q.y0 > 55) && Math.abs(mid(ps).x - mid(ps.map(q => ({ x: q.x0, y: q.y0 }))).x) < 80) { G.sw3 = true; openCP(); return; }
  if (!edit || open || D) return;
  const x = xfOf();
  if (ps.length === 1 && G.onCard && tot > 4) {
    if (!G.pre) { pushH(); G.pre = true; G.raw = { x: x.x, y: x.y }; }
    G.raw.x += dx; G.raw.y += dy; x.x = snapP(G.raw.x); x.y = snapP(G.raw.y); paintAll();
  } else if (ps.length === 2) {
    const a = ps[0], b = ps[1], d = Math.hypot(b.x - a.x, b.y - a.y), an = Math.atan2(b.y - a.y, b.x - a.x), m = mid(ps);
    if (!G.base) { if (!G.pre) { pushH(); G.pre = true; } G.base = { d: d || 1, an, s: x.s, r: x.r, m }; return; }
    x.s = snapS(clamp(G.base.s * d / G.base.d, .3, 3)); x.r = snapR(G.base.r + (an - G.base.an) * 180 / Math.PI);
    x.x += m.x - G.base.m.x; x.y += m.y - G.base.m.y; G.base.m = m; paintAll();
  }
});
function gUp(e) {
  const p = P.get(e.pointerId); if (!p || !G) return;
  P.delete(e.pointerId);
  if (P.size > 0) { G.base = null; return; }
  clearTimeout(G.hold); clearInterval(G.rep);
  const dt = performance.now() - G.t0, dx = p.x - p.x0, dy = p.y - p.y0;
  if (!G.moved && dt < 320 && !G.held && !G.sw3) { if (G.max === 2) undo(); else if (G.max === 3) redo(); }
  else if (G.max === 1 && !edit && !open && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(cur + (dx < 0 ? 1 : -1));
  moved = G.moved || G.max > 1; setTimeout(() => moved = false, 90); G = null;
}
addEventListener('pointerup', gUp); addEventListener('pointercancel', gUp);
document.addEventListener('gesturestart', e => e.preventDefault());

/* ---------------- MOTION: tilt to nudge, shake to undo ---------------- */
let oG = 0, oB = 0, g0 = 0, b0 = 0, lastNudge = 0, shakeAt = 0;
const onOri = e => { oG = e.gamma || 0; oB = e.beta || 0; };
const onMot = e => {
  const a = e.accelerationIncludingGravity; if (!a) return;
  const m = Math.hypot(a.x || 0, a.y || 0, a.z || 0), t = performance.now();
  if (m > 26 && t - shakeAt > 900) { shakeAt = t; undo(); }
};
function motionLoop() {
  if (!motionOn) return;
  if (edit && !open && !G && !D) {
    const f = (v, z) => Math.abs(v) < z ? 0 : (Math.abs(v) - z) * Math.sign(v) * .1;
    const vx = clamp(f(oG - g0, 4), -3.5, 3.5), vy = clamp(f(oB - b0, 4), -3.5, 3.5);
    if (vx || vy) {
      const now = performance.now(); if (now - lastNudge > 900) pushH(); lastNudge = now;
      const x = xfOf(); x.x += vx; x.y += vy; paintAll();
    }
  }
  requestAnimationFrame(motionLoop);
}
async function motionToggle() {
  if (motionOn) { motionOn = false; removeEventListener('deviceorientation', onOri); removeEventListener('devicemotion', onMot); $('#tMotion').classList.remove('on'); $('#tMotion').setAttribute('aria-pressed', false); setSay('Motion off'); return; }
  try {
    for (const K of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) if (K && K.requestPermission) { const r = await K.requestPermission(); if (r !== 'granted') { setSay('Motion permission denied'); return; } }
  } catch (err) { setSay('Motion not available'); return; }
  if (!('DeviceOrientationEvent' in window)) { setSay('No motion sensors here'); return; }
  addEventListener('deviceorientation', onOri); addEventListener('devicemotion', onMot);
  g0 = oG; b0 = oB; motionOn = true; $('#tMotion').classList.add('on'); $('#tMotion').setAttribute('aria-pressed', true);
  setSay('Motion on · tilt to nudge · shake to undo'); note(3, .2); vib(12); if (!edit) setEdit(true);
  setTimeout(() => { g0 = oG; b0 = oB; }, 350); requestAnimationFrame(motionLoop);
}
$('#tMotion').onclick = motionToggle;

/* ---------------- WIRING ---------------- */
$('#bubble').onclick = e => {
  e.stopPropagation(); cpMenu.hidden = true;
  cpick.hidden = !cpick.hidden;
  if (!cpick.hidden) { cpick.style.bottom = ($('.dock').offsetHeight + 6) + 'px'; syncPicker(); note(1, .15); }
};
$$('#modes button').forEach((b, i) => b.onclick = () => setMode(i));
$('#snd').onclick = e => {
  soundOn = !soundOn; e.currentTarget.classList.toggle('off', !soundOn); e.currentTarget.setAttribute('aria-pressed', soundOn);
  if (soundOn) { note(0, .25); setSay('Sound on'); } else setSay('Sound off');
};
function bindCard(el, i) {
  const act = () => { if (moved || edit) return; if (i !== cur) go(i); else toggle(); };
  el.addEventListener('click', act);
  el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
}
stage.addEventListener('click', e => { if (open && !e.target.closest('.card') && !e.target.closest('.chip')) toggle(false); });
addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && k === 'y') { e.preventDefault(); redo(); }
  else if (mod && k === 'c') { e.preventDefault(); doCopy(e.shiftKey); }
  else if (mod && k === 'x') { e.preventDefault(); doCut(); }
  else if (mod && k === 'v') { e.preventDefault(); doPaste(); }
  else if (mod && k === 'd') { e.preventDefault(); doDup(); }
  else if (e.target.tagName === 'INPUT') return;
  else if (k === 'e') setEdit(!edit);
  else if (e.key === 'ArrowRight') go(cur + 1); else if (e.key === 'ArrowLeft') go(cur - 1);
  else if (e.key === 'Escape') { if (!cpMenu.hidden || !cpick.hidden) closePops(); else if (open) toggle(false); else if (edit) setEdit(false); }
  else if (open && /^[1-5]$/.test(e.key)) pickChip(+e.key - 1);
});
if (C.amb === 'tilt') {
  stage.addEventListener('pointermove', e => {
    if (open || edit || P.size) return;
    const r = stage.getBoundingClientRect(), lf = $('.card.cur .lift');
    if (!lf) return;
    lf.style.setProperty('--tx', ((e.clientX - r.left) / r.width - .5) * 22 + 'deg');
    lf.style.setProperty('--ty', -((e.clientY - r.top) / r.height - .5) * 18 + 'deg');
  });
  stage.addEventListener('pointerleave', () => $$('.lift').forEach(l => { l.style.setProperty('--tx', '0deg'); l.style.setProperty('--ty', '0deg'); }));
}
addEventListener('resize', () => { measure(); layout(); });

measure(); renderCards(true); setMode(C.mode0 || 0, true); fillChips(); layout();
setSay('Tap the card · swipe for more');
document.addEventListener('pointerdown', () => ctx(), { once: true });
})();
