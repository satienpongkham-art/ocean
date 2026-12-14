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
