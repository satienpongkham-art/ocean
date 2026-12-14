// ตัวสร้างแท่งราคาสังเคราะห์ในรูปแบบเดียวกับ Twelve Data (ฟิลด์เป็นสตริง, ใหม่สุดมาก่อน)
// ไม่ใช้ข้อมูลจริงจาก API

const pad = (n) => String(n).padStart(2, '0');

export function fmtThai(ms, dateOnly = false) {
  const d = new Date(ms);
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  if (dateOnly) return date;
  return `${date} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`;
}

export function thaiToMs(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2}))?/.exec(iso);
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
}

export function bar(isoThai, o, h, l, c) {
  return { datetime: isoThai, open: String(o), high: String(h), low: String(l), close: String(c) };
}

// n แท่งเริ่มที่ startIsoThai (เก่าสุด) · priceFn(i) = ราคาปิด · คืนค่าใหม่สุดมาก่อน
export function series(startIsoThai, intervalMin, n, priceFn) {
  const start = thaiToMs(startIsoThai);
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = priceFn(i);
    const o = i === 0 ? c - 0.3 : priceFn(i - 1);
    const t = fmtThai(start + i * intervalMin * 60000, intervalMin >= 1440);
    out.push(bar(t, o.toFixed(2), (Math.max(o, c) + 0.3).toFixed(2), (Math.min(o, c) - 0.3).toFixed(2), c.toFixed(2)));
  }
  return out.reverse();
}

// ---- "โลก" ของแท่งราคาสำหรับทดสอบ Bot.js: Bar[] {t,o,h,l,c} (Thai-local ms) เรียงเก่าไปใหม่ ----

const r2 = (x) => Math.round(x * 100) / 100;

// EMA ตัวสุดท้าย (เริ่มด้วย SMA) แบบเดียวกับ Logic.js
function emaLast(values, period) {
  let e = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const a = 2 / (period + 1);
  for (let i = period; i < values.length; i++) e = a * values[i] + (1 - a) * e;
  return e;
}

// แท่งขาขึ้นเรียบ ๆ ทุก stepMin นาที จาก startMs ถึง untilMs (รวม) · ราคาปิด = p0 + slope*i
function trendBars(startMs, untilMs, stepMin, p0, slope) {
  const out = [];
  for (let t = startMs, i = 0; t <= untilMs; t += stepMin * 60000, i++) {
    const c = r2(p0 + slope * i);
    const o = i === 0 ? r2(c - 0.3) : out[i - 1].c;
    out.push({ t, o, h: r2(Math.max(o, c) + 0.3), l: r2(Math.min(o, c) - 0.3), c });
  }
  return out;
}

// เทรนด์ H1/H4 ขึ้น, PDH/PDL อยู่ไกลจากราคา (Setup 3 ไม่ยิง), แท่ง 15m แต่ละแท่งใน pins
// เป็น pin bar ที่แตะ ema20 แล้วปิดเหนือ (Setup 1 BUY) · ข้อมูลไปถึงแท่งที่เปิด until
export function setup1World({ pins = ['2026-12-14 14:45'], until = '2026-12-14 17:00' } = {}) {
  const step = 15 * 60000;
  const untilT = thaiToMs(until);
  const pinSet = new Set(pins.map(thaiToMs));
  const m15 = [];
  for (let t = thaiToMs(pins[0]) - 59 * step; t <= untilT; t += step) {
    const prev = m15[m15.length - 1];
    if (pinSet.has(t)) {
      const e = emaLast(m15.map((b) => b.c), 20);
      const c = r2(e + 3);
      m15.push({ t, o: r2(c - 0.5), h: r2(c + 0.1), l: r2(e - 0.2), c });
    } else {
      const c = prev ? r2(prev.c + 0.2) : 2090;
      const o = prev ? prev.c : r2(c - 0.3);
      m15.push({ t, o, h: r2(Math.max(o, c) + 0.3), l: r2(Math.min(o, c) - 0.3), c });
    }
  }
  return {
    m15,
    h1: trendBars(thaiToMs('2026-12-10 00:00'), untilT, 60, 2000, 0.5),
    h4: trendBars(thaiToMs('2026-11-25 00:00'), untilT, 240, 1900, 2),
    d1: trendBars(thaiToMs('2026-12-01 00:00'), untilT, 1440, 1800, 1),
    pinBars: m15.filter((b) => pinSet.has(b.t))
  };
}

// Bar[] -> values แบบ Twelve Data (สตริง, ใหม่สุดมาก่อน)
export function toValues(bars, dateOnly = false) {
  return bars.map((b) => bar(fmtThai(b.t, dateOnly), b.o.toFixed(2), b.h.toFixed(2), b.l.toFixed(2), b.c.toFixed(2))).reverse();
}
