// The page: a lotus pond seen the way a child draws it (far bank at the top, near bank at the bottom).
// World page 1600 × 2600. Background lines boil at 0.6, background colouring never boils.
import { line, fill, dab, ellipse, handCircle, smooth, xf, CAM, W, H } from './crayon.js';
import { PAL } from './pal.js';
import { clamp, lerp, hash, mulberry } from '/core/lib.js';
const K = PAL.crayon;
export const PAGE = { w: 1600, h: 2600 };
export const pr = (t, a, b) => clamp((t - a) / (b - a));
export const BANK = 2050;           // near bank water line
export const FAR = 640;             // far bank water line

// ——— the heart the boat paddles (white wax, revealed by the dusk wash) ———
// heart curve: u = 0 tip (bottom) → 0.5 dip (top centre, where the duckling waits) → 1 tip again; left lobe first.
const HK = { x: 800, y: 1376, kx: 27, ky: 37.3 };
export function heartAt(u) {
  const th = Math.PI + u * 2 * Math.PI;   // π → 3π: left lobe (π..2π) then right lobe (2π..3π)
  const hx = 16 * Math.pow(Math.sin(th), 3), hy = 13 * Math.cos(th) - 5 * Math.cos(2 * th) - 2 * Math.cos(3 * th) - Math.cos(4 * th);
  return [HK.x + HK.kx * hx, HK.y - HK.ky * hy];
}
export const HEART = Array.from({ length: 121 }, (_, i) => heartAt(i / 120));

// ——— scenery data ———
const R = mulberry(4242);
const PADS = [[250, 820, 1.0], [520, 760, 0.8], [1130, 790, 0.9], [1390, 900, 1.1], [190, 1230, 1.2], [1430, 1300, 1.0], [330, 1580, 0.9], [1290, 1640, 1.15], [180, 1880, 1.0], [1400, 1930, 0.9], [610, 1840, 0.75], [1030, 1480, 0.7], [560, 1120, 0.65]];
const FLOWERS = [[250, 806, 1.0], [1390, 884, 0.9], [190, 1214, 1.0], [1290, 1626, 0.95], [1400, 1916, 0.75]];
const BUDS = [[420, 900], [1220, 1080], [120, 1450], [1490, 1500], [470, 1990]];
const RIPPLES = Array.from({ length: 46 }, (_, i) => [130 + R() * 1340, 700 + R() * 1320, 30 + R() * 40, R()]);
const TUFTS_FAR = Array.from({ length: 16 }, (_, i) => [40 + i * 100 + R() * 40, 600 + R() * 20]);
const TUFTS_NEAR = Array.from({ length: 22 }, (_, i) => [30 + (i % 18) * 92 + R() * 30, 2150 + R() * 700]).filter(([x, y]) => !(x > 90 && x < 520 && y < 2290));   // keep the title clear
const NEAR_FLOWERS = Array.from({ length: 14 }, (_, i) => [60 + R() * 1480, 2160 + R() * 380, R()]).filter(([x, y]) => !(x > 90 && x < 520 && y < 2290));
export const STEP_PAD = [760, 1960];   // the pad Khao tries to step on

// drawing-on time for an element at height y (the pond is drawn along Khao's gaze, bottom → top, 5.0–8.0 s)
export function drawT(y) { if (y > BANK + 40) return -10; return 5.0 + clamp((BANK + 40 - y) / (BANK + 40 - 300)) * 2.6; }
const rv = (t, y, d = 0.7) => clamp((t - drawT(y)) / d);

export function lilyPad(L, x, y, s, seed, draw = 1, o = {}) {
  const r = 62 * s, ry = 30 * s;
  const notch = 0.35 + hash(seed) * 0.4;
  const pts = [[x, y]];
  for (let i = 0; i <= 28; i++) { const a = notch + 0.32 + i / 28 * (Math.PI * 2 - 0.64); pts.push([x + Math.cos(a) * r * (1 + 0.04 * Math.sin(a * 3 + seed)), y + Math.sin(a) * ry]); }
  pts.push([x, y]);
  fill(o.F || L, pts, { col: K.green, p: 0.86, gap: 8, w: 10, ang: 0.25, seed, over: 3, draw, boil: o.boil ?? 0 });
  line(L, pts, { w: 5.5, seed: seed + 1, draw, boil: o.lboil ?? 0.6 });
  line(L, [[x, y], [x + Math.cos(notch + 3.2) * r * 0.7, y + Math.sin(notch + 3.2) * ry * 0.7]], { w: 3, p: 0.5, seed: seed + 2, draw, boil: 0.6 });
}
export function lotusBG(L, x, y, s, seed, draw = 1) {
  const pet = (a, len, wid) => xf(smooth([[0, 0], [wid, -len * 0.5], [0, -len], [-wid, -len * 0.5]], 4), { x, y, r: a, s });
  [-0.95, -0.5, 0, 0.5, 0.95].forEach((a, i) => {
    const p = pet(a, i === 2 ? 64 : 54, 18);
    fill(L, p, { col: K.pink, p: 0.86, gap: 5, w: 7, ang: 1.3 + a, seed: seed + i, over: 1.5, draw, boil: 0 });
    line(L, p, { w: 4.5, seed: seed + 10 + i, draw, boil: 0.6 });
  });
  dab(L, x, y - 10 * s, 9 * s, { col: K.lemon, p: 0.9, seed: seed + 20, boil: 0 });
}
function bud(L, x, y, seed, draw) {
  line(L, [[x, y + 50], [x + 4, y + 20], [x, y]], { w: 4, col: K.green, p: 0.9, seed, draw, boil: 0.6 });
  const b = smooth([[x, y + 4], [x + 14, y - 16], [x, y - 40], [x - 14, y - 16]], 4);
  fill(L, b, { col: K.pink, p: 0.86, gap: 5, w: 7, ang: 1.4, seed: seed + 1, draw, boil: 0 });
  line(L, b, { w: 4, seed: seed + 2, draw, boil: 0.6 });
}
function palm(L, x, y, s, seed, draw) {
  const trunk = [[x, y], [x + 10 * s, y - 120 * s], [x + 30 * s, y - 230 * s]];
  line(L, trunk, { w: 14, col: K.brown, p: 0.9, seed, draw, boil: 0.6 });
  [0, 1, 2].forEach(k => line(L, [[x - 12 * s + k * 4, y - (60 + k * 60) * s], [x + 14 * s + k * 6, y - (64 + k * 60) * s]], { w: 3, col: K.ink, p: 0.6, seed: seed + 10 + k, draw, boil: 0.6 }));
  const top = [x + 30 * s, y - 230 * s];
  [[-1.0, 130], [-0.4, 140], [0.3, 140], [0.9, 125], [-2.3, 120], [2.6, 110]].forEach(([a, len], i) => {
    const e = [top[0] + Math.sin(a) * len * s, top[1] - Math.cos(a) * len * s * 0.45 + 30 * s];
    const m = [(top[0] + e[0]) / 2, Math.min(top[1], e[1]) - 26 * s];
    const leaf = [top, m, e, [m[0] + 6, m[1] + 30 * s]];
    fill(L, smooth(leaf, 5), { col: K.green, p: 0.88, gap: 7, w: 9, ang: a, seed: seed + 20 + i, over: 2, draw, boil: 0 });
    line(L, smooth([top, m, e], 5, false), { w: 5, seed: seed + 30 + i, draw, boil: 0.6 });
  });
  [[-12, 8], [10, 14], [0, 22]].forEach(([dx, dy], i) => dab(L, top[0] + dx * s, top[1] + dy * s, 11 * s, { col: K.brown, p: 0.9, seed: seed + 40 + i, boil: 0 }));
}
function reeds(L, x, y, seed, draw) {
  [-14, 0, 16].forEach((dx, i) => {
    const h = 110 + hash(seed + i) * 60;
    line(L, [[x + dx, y], [x + dx + 6, y - h]], { w: 4, col: K.green, p: 0.9, seed: seed + i, draw, boil: 0.6 });
    const c = [x + dx + 6, y - h];
    fill(L, ellipse(c[0], c[1] + 10, 7, 20, 14), { col: K.brown, p: 0.95, gap: 3, w: 5, seed: seed + 5 + i, draw, boil: 0 });
  });
}
function tuft(L, x, y, seed, draw, col = K.ink) {
  line(L, [[x - 16, y], [x - 10, y - 26], [x - 4, y], [x + 2, y - 34], [x + 8, y], [x + 16, y - 24], [x + 20, y]], { w: 4.5, col, p: 0.85, seed, draw, boil: 0.6 });
}
export function sun(L, t, seed = 300) {
  // sets during the dusk (45–52 s); a smiling child's sun
  const set = pr(t, 44.5, 51.5);
  const c = [1250, lerp(250, 470, set * set)];
  const r = 88;
  fill(L, handCircle(c[0], c[1], r, seed, 0, 40), { col: K.lemon, p: 0.9, gap: 8, w: 10, seed, over: 3, boil: 0, draw: rv(t, 250) });
  line(L, handCircle(c[0], c[1], r, seed + 1), { w: 6, seed: seed + 2, boil: 0.6, draw: rv(t, 250) });
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + 0.2; line(L, [[c[0] + Math.cos(a) * (r + 18), c[1] + Math.sin(a) * (r + 18)], [c[0] + Math.cos(a) * (r + 48), c[1] + Math.sin(a) * (r + 48)]], { w: 6, col: K.orange, p: 0.9, seed: seed + 10 + i, boil: 0.6, draw: rv(t, 230) }); }
  // closed smiling eyes
  [-28, 28].forEach((dx, i) => line(L, [[c[0] + dx - 12, c[1] - 6], [c[0] + dx, c[1] + 2], [c[0] + dx + 12, c[1] - 6]], { w: 5, seed: seed + 30 + i, boil: 0.6, draw: rv(t, 250) }));
  line(L, [[c[0] - 22, c[1] + 24], [c[0], c[1] + 36], [c[0] + 22, c[1] + 24]], { w: 5, seed: seed + 40, boil: 0.6, draw: rv(t, 250) });
  // the far bank hides the bottom of the setting sun
  return c;
}

// BG = {f, l}: colour and lines. WAX: white-wax layer (the heart). t: film time; heartDraw: 0..1 how much of the wake has been "drawn" by the boat
export function drawWorld(BG, WAX, t, heartDraw) {
  const Lf = BG.f, Ll = BG.l;
  // near bank grass
  const near = [[-100, BANK - 10], [400, BANK + 4], [800, BANK + 18], [1200, BANK + 4], [1700, BANK - 10], [1700, 3100], [-100, 3100]];
  fill(Lf, near, { col: K.green, p: 0.82, gap: 11, w: 12, ang: 0.4, seed: 11, over: 4, boil: 0 });
  TUFTS_NEAR.forEach(([x, y], i) => tuft(Ll, x, y, 40 + i, 1));
  NEAR_FLOWERS.forEach(([x, y, k], i) => { dab(Lf, x, y, 10, { col: k < 0.5 ? K.pink : K.lemon, p: 0.95, seed: 70 + i, boil: 0 }); dab(Lf, x, y, 4, { col: K.orange, p: 1, seed: 90 + i, boil: 0 }); });
  // stone where Khao starts
  const stone = smooth([[1160, 2190], [1200, 2158], [1260, 2162], [1290, 2190], [1250, 2208], [1190, 2206]], 5);
  fill(Lf, stone, { col: K.tin, p: 0.55, gap: 8, w: 9, seed: 13, boil: 0 }); line(Ll, stone, { w: 5, seed: 14, boil: 0.6 });
  // pond outline + water: squiggle ripple lines on bare paper (bare paper lets the dusk wash colour the water later)
  line(Ll, near.slice(0, 5), { w: 7, seed: 20, boil: 0.6 });   // the near shore
  // a band of blue hatching just inside the shore
  RIPPLES.forEach(([x, y, l, k], i) => {
    const d = rv(t, y, 0.5); if (d <= 0) return;
    const pts = []; for (let j = 0; j <= 8; j++) pts.push([x + j / 8 * l * 2 - l, y + Math.sin(j / 8 * Math.PI * 2 + k * 6) * 6]);
    line(Ll, pts, { w: 4.5, col: K.sky, p: 0.95, seed: 200 + i, draw: d, boil: 0.6, taper: 0.4 });
  });
  // far bank
  const far = [[-100, FAR + 6], [400, FAR - 14], [800, FAR - 26], [1200, FAR - 14], [1700, FAR + 6], [1700, 420], [1200, 440], [800, 420], [400, 440], [-100, 420]];
  const dFar = rv(t, 500, 0.9);
  sun(Lf, t);
  fill(Lf, far, { col: K.green, p: 0.84, gap: 11, w: 12, ang: -0.3, seed: 31, over: 4, boil: 0, draw: dFar });
  line(Ll, far.slice(0, 5), { w: 7, seed: 32, boil: 0.6, draw: dFar });   // the far shore
  TUFTS_FAR.forEach(([x, y], i) => tuft(Ll, x, y - 160, 60 + i, dFar));
  palm(Lf, 230, 470, 1.15, 400, rv(t, 420, 0.9)); palm(Lf, 1430, 480, 1.0, 450, rv(t, 420, 0.9));
  [[640, 640], [980, 636], [130, 1020], [1500, 1180]].forEach(([x, y], i) => reeds(Lf, x, y, 500 + i * 7, rv(t, y)));
  // lily pads, flowers, buds
  PADS.forEach(([x, y, s], i) => lilyPad(Ll, x, y, s, 600 + i * 5, rv(t, y), { F: Lf }));
  lilyPad(Ll, STEP_PAD[0], STEP_PAD[1], 1.15, 690, rv(t, STEP_PAD[1]), { F: Lf });
  FLOWERS.forEach(([x, y, s], i) => lotusBG(Lf, x, y, s, 700 + i * 30, rv(t, y)));
  BUDS.forEach(([x, y], i) => bud(Lf, x, y, 900 + i * 4, rv(t, y)));
  // the hidden heart: white wax laid down behind the boat (invisible on bare paper until the wash passes)
  if (heartDraw > 0) {
    const n = Math.max(2, Math.round(HEART.length * heartDraw));
    line(WAX, HEART.slice(0, n), { col: K.white, w: 10, p: 1, seed: 960, boil: 0, wob: 1.4, taper: 0.1 });
    for (let i = 4; i < n; i += 8) { const [x, y] = HEART[i]; line(WAX, [[x - 22, y + 16], [x, y + 22], [x + 22, y + 16]], { col: K.white, w: 6, p: 1, seed: 970 + i, boil: 0 }); }
  }
}

// ——— the rose dusk wash: bands from the top of the page down, 45.0–48.4 s ———
export const BANDS = [
  { y0: -150, y1: 700, t0: 45.0, t1: 45.95, dir: 1, seed: 1 },
  { y0: 620, y1: 1350, t0: 45.8, t1: 46.75, dir: -1, seed: 2 },
  { y0: 1270, y1: 1960, t0: 46.6, t1: 47.55, dir: 1, seed: 3 },
  { y0: 1880, y1: 3150, t0: 47.4, t1: 48.4, dir: -1, seed: 4 },
];
const X0 = -260, X1 = 1860;
export function bandFront(b, t) { const u = clamp((t - b.t0) / (b.t1 - b.t0)); const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; const v = 0.15 * u + 0.85 * e; return b.dir > 0 ? lerp(X0, X1, v) : lerp(X1, X0, v); }
export function drawWash(LW, t) {
  const g = LW.g; g.save();
  g.setTransform(CAM.s, 0, 0, CAM.s, W / 2 - CAM.x * CAM.s, H / 2 - CAM.y * CAM.s);
  for (const b of BANDS) {
    if (t < b.t0) continue;
    const f = bandFront(b, t), moving = t < b.t1;
    const top = [], bot = [];
    for (let x = X0; x <= X1; x += 40) {
      top.push([x, b.y0 + 10 * (Math.sin(x * 0.006 + b.seed) + 0.6 * Math.sin(x * 0.017 + b.seed * 3)) + 10 * hash(x * 0.37 + b.seed)]);
      bot.push([x, b.y1 + 12 * (Math.sin(x * 0.005 + b.seed * 2) + 0.5 * Math.sin(x * 0.019 + b.seed)) + 12 * hash(x * 0.71 + b.seed)]);
    }
    const frontX = y => f + b.dir * 70 * Math.sin(clamp((y - b.y0) / (b.y1 - b.y0)) * Math.PI) + 12 * Math.sin(y * 0.05);
    g.save(); g.beginPath();
    if (b.dir > 0) { g.moveTo(X0 - 50, b.y0 - 200); for (let y = b.y0 - 200; y <= b.y1 + 200; y += 20) g.lineTo(frontX(y), y); g.lineTo(X0 - 50, b.y1 + 200); }
    else { g.moveTo(X1 + 50, b.y0 - 200); for (let y = b.y0 - 200; y <= b.y1 + 200; y += 20) g.lineTo(frontX(y), y); g.lineTo(X1 + 50, b.y1 + 200); }
    g.closePath(); g.clip();
    const shape = new Path2D(); top.forEach(([x, y], i) => i ? shape.lineTo(x, y) : shape.moveTo(x, y)); for (let i = bot.length - 1; i >= 0; i--) shape.lineTo(bot[i][0], bot[i][1]); shape.closePath();
    g.fillStyle = '#000'; g.globalAlpha = 0.62; g.fill(shape);
    g.save(); g.clip(shape);
    const Rb = mulberry(b.seed * 97);
    for (let i = 0; i < 22; i++) {
      const yy = lerp(b.y0, b.y1, Rb()), wdt = 6 + Rb() * 28, dark = Rb() < 0.55;
      g.beginPath(); for (let x = X0; x <= X1; x += 60) { const y = yy + 12 * Math.sin(x * 0.002 + i) + 5 * Math.sin(x * 0.01 + i * 2); x === X0 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.lineWidth = dark ? wdt : wdt * 0.5; g.globalCompositeOperation = dark ? 'source-over' : 'destination-out'; g.globalAlpha = dark ? 0.1 + Rb() * 0.1 : 0.04 + Rb() * 0.06; g.strokeStyle = '#000'; g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    g.beginPath(); for (let y = b.y0 - 80; y <= b.y1 + 80; y += 16) { const x = frontX(y) - b.dir * 14; y === b.y0 - 80 ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.lineWidth = moving ? 30 : 20; g.globalAlpha = moving ? 0.26 : 0.12; g.stroke();
    g.restore(); g.restore();
  }
  g.restore();
}
