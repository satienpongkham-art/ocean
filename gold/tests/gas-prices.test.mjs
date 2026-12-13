import test from 'node:test'; import assert from 'node:assert/strict';
import { TD_BASE, tdRequest, parseTd, mergeBars, fetchLatest, backfillPages } from '../gas/prices.js';

const U = (s) => Date.parse(s + 'Z');
const MIN = 60000;
const row = (dt, o, h, l, c) => ({ datetime: dt, open: String(o), high: String(h), low: String(l), close: String(c) });
const tdJson = (rows) => JSON.stringify({ meta: { symbol: 'XAU/USD', interval: '5min' }, values: rows, status: 'ok' });

test('url has no key and the header carries it', () => {
  const r = tdRequest({ key: 'SECRET123', outputsize: 24 });
  assert.ok(r.url.startsWith(TD_BASE + '/time_series?'));
  assert.match(r.url, /symbol=XAU%2FUSD|symbol=XAU\/USD/);
  assert.match(r.url, /interval=5min/); assert.match(r.url, /outputsize=24/); assert.match(r.url, /timezone=UTC/);
  assert.doesNotMatch(r.url, /SECRET123/); assert.doesNotMatch(r.url, /end_date/);
  assert.deepEqual(r.headers, { Authorization: 'apikey SECRET123' });
  const p = tdRequest({ key: 'k', outputsize: 5000, endDate: U('2026-12-14T10:05:00') });
  assert.match(p.url, /end_date=2026-12-14%2010%3A05%3A00/);
});

test('parseTd turns a newest-first page into ascending numeric bars', () => {
  const text = tdJson([row('2026-12-14 10:10:00', 4, 5, 3, 4.5), row('2026-12-14 10:05:00', 3, 4, 2, 3.5),
    row('2026-12-14 10:00:00', 2, 3, 1, 2.5)]);
  const r = parseTd(200, text);
  assert.equal(r.ok, true);
  assert.deepEqual(r.bars.map((b) => b.t), [U('2026-12-14T10:00:00'), U('2026-12-14T10:05:00'), U('2026-12-14T10:10:00')]);
  assert.deepEqual(r.bars[0], { t: U('2026-12-14T10:00:00'), o: 2, h: 3, l: 1, c: 2.5 });
});

test('parseTd reports errors in Thai without crashing', () => {
  const e1 = parseTd(200, '{"code":401,"message":"**apikey** parameter is incorrect","status":"error"}');
  assert.equal(e1.ok, false); assert.match(e1.error, /401/);
  for (const [code, text] of [[429, ''], [200, 'oops'], [500, '{"x":1}'], [200, '{"status":"ok","values":[]}'], [200, '{"status":"ok"}']]) {
    const r = parseTd(code, text);
    assert.equal(r.ok, false, code + ' ' + text); assert.equal(typeof r.error, 'string'); assert.ok(r.error.length > 0);
  }
});

test('mergeBars drops closed-market and unclosed bars, dedupes and caps', () => {
  const b = (s, c) => ({ t: U(s), o: c, h: c + 1, l: c - 1, c: c });
  const stored = [b('2026-12-14T10:00:00', 1), b('2026-12-14T10:05:00', 2)];
  const fresh = [b('2026-12-14T10:05:00', 22), b('2026-12-14T10:10:00', 3), b('2026-12-12T10:00:00', 9) /* Saturday */,
    b('2026-12-14T10:15:00', 4) /* still forming */];
  const now = U('2026-12-14T10:18:00');
  const all = mergeBars(stored, fresh, now, 100);
  assert.deepEqual(all.map((x) => x.c), [1, 22, 3]);
  assert.deepEqual(mergeBars(stored, fresh, now, 2).map((x) => x.c), [22, 3]);
});

function fakeHttp(answers) {
  const calls = [];
  return { calls, fetch(url, opts) { calls.push({ url, opts }); const a = answers.shift(); return a || { code: 500, text: '' }; } };
}

test('fetchLatest makes one call with the key in the header and never leaks it', () => {
  const http = fakeHttp([{ code: 200, text: '{"code":403,"message":"bad key SECRETKEY","status":"error"}' }]);
  const r = fetchLatest({ http }, 'SECRETKEY', 24);
  assert.equal(http.calls.length, 1);
  assert.equal(http.calls[0].opts.headers.Authorization, 'apikey SECRETKEY');
  assert.equal(r.ok, false); assert.doesNotMatch(r.error, /SECRETKEY/);
});

test('backfillPages pages back with end_date and sleeps between calls', () => {
  const page1 = tdJson([row('2026-12-14 10:05:00', 2, 3, 1, 2), row('2026-12-14 10:00:00', 1, 2, 0, 1)]);
  const page2 = tdJson([row('2026-12-14 09:55:00', 0, 1, -1, 0.5), row('2026-12-14 09:50:00', 0, 1, -1, 0.2)]);
  const http = fakeHttp([{ code: 200, text: page1 }, { code: 200, text: page2 }, { code: 429, text: '' }]);
  const sleeps = [];
  const r = backfillPages({ http, sleep: (ms) => sleeps.push(ms) }, 'K', 5, 8000);
  assert.equal(r.calls, 3);
  assert.deepEqual(sleeps, [8000, 8000]);
  assert.equal(r.bars.length, 4);
  assert.deepEqual(r.bars.map((b) => b.t), [U('2026-12-14T09:50:00'), U('2026-12-14T09:55:00'), U('2026-12-14T10:00:00'), U('2026-12-14T10:05:00')]);
  assert.equal(typeof r.error, 'string');
  assert.doesNotMatch(http.calls[0].url, /end_date/);
  assert.match(http.calls[1].url, /end_date=2026-12-14%2009%3A55%3A00/);
  assert.match(http.calls[2].url, /end_date=2026-12-14%2009%3A45%3A00/);
});

test('backfillPages stops on an empty page without an error', () => {
  const http = fakeHttp([{ code: 200, text: tdJson([row('2026-12-14 10:00:00', 1, 2, 0, 1)]) },
    { code: 200, text: '{"code":400,"message":"No data is available on the specified dates.","status":"error"}' }]);
  const r = backfillPages({ http, sleep() {} }, 'K', 5, 0);
  assert.equal(r.calls, 2); assert.equal(r.bars.length, 1); assert.equal(r.error, null);
});
