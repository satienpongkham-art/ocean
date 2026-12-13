// Deterministic synthetic XAUUSD-like 5m series for tests and demos (not market data).
import { isMarketOpen } from './market.js';

const STEP = 300000, DAY = 86400000;
const KIND = {
  up:       { drift: 0.04,  sigma: 0.6, revert: 0 },
  down:     { drift: -0.04, sigma: 0.6, revert: 0 },
  range:    { drift: 0,     sigma: 0.6, revert: 0.02 },
  volatile: { drift: 0,     sigma: 2.4, revert: 0 },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(x) { return Math.round(x * 100) / 100; }

export function synthetic(opts) {
  const rnd = mulberry32(opts.seed);
  const gauss = function () {
    const u = Math.max(rnd(), 1e-12), v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const base = opts.base === undefined ? 2000 : opts.base;
  const start = Math.ceil(opts.start / STEP) * STEP;
  const out = [];
  let price = base, t = start;
  for (const seg of opts.segments) {
    const p = KIND[seg.kind];
    const anchor = price;
    const end = t + seg.days * DAY;
    for (; t < end; t += STEP) {
      if (!isMarketOpen(t)) continue;
      const o = price;
      const c = o + p.drift - p.revert * (o - anchor) + p.sigma * gauss();
      const h = Math.max(o, c) + Math.abs(p.sigma * 0.5 * gauss());
      const l = Math.min(o, c) - Math.abs(p.sigma * 0.5 * gauss());
      const bar = { t: t, o: round2(o), h: round2(h), l: round2(l), c: round2(c) };
      bar.h = Math.max(bar.h, bar.o, bar.c);
      bar.l = Math.min(bar.l, bar.o, bar.c);
      out.push(bar);
      price = bar.c;
    }
  }
  return out;
}
