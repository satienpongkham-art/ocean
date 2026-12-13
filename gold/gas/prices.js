// ราคา XAU/USD จาก Twelve Data (แท่ง 5 นาทีเท่านั้น — 15m/1H/4H ย่อเองใน engine)
import { normalize, marketHoursOnly, closedOnly } from '../engine/candles.js';

export const TD_BASE = 'https://api.twelvedata.com';
const MIN = 60000;

function pad(n) { return (n < 10 ? '0' : '') + n; }
function tdTime(t) {
  const d = new Date(t);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' +
    pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) + ':' + pad(d.getUTCSeconds());
}

export function tdRequest(o) {
  let url = TD_BASE + '/time_series?symbol=' + encodeURIComponent('XAU/USD') + '&interval=5min&outputsize=' + o.outputsize +
    '&timezone=UTC';
  if (o.endDate !== undefined && o.endDate !== null) url += '&end_date=' + encodeURIComponent(tdTime(o.endDate));
  return { url: url, headers: { Authorization: 'apikey ' + o.key } };
}

export function parseTd(code, text) {
  let j = null;
  try { j = JSON.parse(text); } catch (e) { j = null; }
  if (j && j.status === 'error') {
    const noData = j.code === 400 && /no data/i.test(String(j.message || ''));
    return { ok: false, empty: noData, error: 'Twelve Data ตอบข้อผิดพลาด ' + j.code + ': ' + String(j.message || '').slice(0, 120) };
  }
  if (code !== 200) return { ok: false, empty: false, error: 'Twelve Data ตอบ HTTP ' + code };
  if (!j) return { ok: false, empty: false, error: 'Twelve Data ตอบข้อมูลที่อ่านไม่ได้' };
  if (!Array.isArray(j.values)) return { ok: false, empty: false, error: 'Twelve Data ไม่ได้ส่งแท่งราคามา' };
  if (!j.values.length) return { ok: false, empty: true, error: 'Twelve Data ไม่มีข้อมูลในช่วงนี้' };
  const bars = j.values.map(function (v) {
    return { t: Date.parse(String(v.datetime).replace(' ', 'T') + 'Z'), o: parseFloat(v.open), h: parseFloat(v.high),
      l: parseFloat(v.low), c: parseFloat(v.close) };
  });
  return { ok: true, bars: normalize(bars) };
}

export function mergeBars(stored, fresh, now, cap) {
  const all = closedOnly(marketHoursOnly(normalize((stored || []).concat(fresh || []))), now, 5);
  return all.length > cap ? all.slice(all.length - cap) : all;
}

function scrub(r, key) {
  if (r.ok || !key) return r;
  return { ok: false, empty: r.empty, error: String(r.error).split(key).join('***') };
}

function call(io, key, n, endDate) {
  const req = tdRequest({ key: key, outputsize: n, endDate: endDate });
  const res = io.http.fetch(req.url, { method: 'get', headers: req.headers });
  return scrub(parseTd(res.code, res.text), key);
}

export function fetchLatest(io, key, n) { return call(io, key, n, null); }

export function backfillPages(io, key, pages, sleepMs) {
  let bars = [], calls = 0, error = null, end = null;
  for (let p = 0; p < pages; p++) {
    if (calls > 0) io.sleep(sleepMs);
    const r = call(io, key, 5000, end);
    calls++;
    if (!r.ok) { if (!r.empty) error = r.error; break; }
    bars = normalize(r.bars.concat(bars));
    end = r.bars[0].t - 5 * MIN;
  }
  return { bars: bars, calls: calls, error: error };
}
