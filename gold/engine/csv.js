// CSV loader for 5m candles: header `time,open,high,low,close[,volume]` (any order, case-insensitive).
// `time` is ISO (no zone = UTC) or epoch seconds/ms. Bad rows and bars outside market hours are skipped.
import { normalize, marketHoursOnly } from './candles.js';

function parseTime(s) {
  if (/^\d+(\.\d+)?$/.test(s)) { const n = Number(s); return n < 1e11 ? n * 1000 : n; }
  let iso = s.replace(' ', 'T');
  if (!/(Z|[+-]\d\d:?\d\d)$/.test(iso)) iso += 'Z';
  return Date.parse(iso);
}

export function parseCandlesCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
  if (!lines.length) return [];
  const head = lines[0].split(',').map(function (h) { return h.trim().toLowerCase(); });
  const col = {};
  for (const k of ['time', 'open', 'high', 'low', 'close']) col[k] = head.indexOf(k);
  if (col.time < 0) col.time = Math.max(head.indexOf('date'), head.indexOf('datetime'));
  for (const k of Object.keys(col)) if (col[k] < 0) throw new Error('CSV: ไม่พบคอลัมน์ ' + k);
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const f = lines[i].split(',').map(function (x) { return x.trim(); });
    out.push({ t: parseTime(f[col.time] || ''), o: Number(f[col.open]), h: Number(f[col.high]), l: Number(f[col.low]), c: Number(f[col.close]) });
  }
  return marketHoursOnly(normalize(out));
}
