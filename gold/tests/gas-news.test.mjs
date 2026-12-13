import test from 'node:test'; import assert from 'node:assert/strict';
import { FF_URL, RSS_URL, parseCalendar, parseRssTitles, upcoming } from '../gas/news.js';

const U = (s) => Date.parse(s + 'Z');
const H = 3600000;

const FF = JSON.stringify([
  { title: 'Bank Holiday', country: 'USD', date: '2026-12-14T00:00:00-05:00', impact: 'Holiday', forecast: '', previous: '' },
  { title: 'German ZEW', country: 'EUR', date: '2026-12-15T05:00:00-05:00', impact: 'Medium', forecast: '', previous: '' },
  { title: 'CPI m/m', country: 'USD', date: '2026-12-15T08:30:00-05:00', impact: 'High', forecast: '0.3%', previous: '0.2%' },
  { title: 'Broken', country: 'USD', date: 'not a date', impact: 'High' },
]);

test('feed urls are the public calendar and Google News RSS', () => {
  assert.equal(FF_URL, 'https://nfs.faireconomy.media/ff_calendar_thisweek.json');
  assert.match(RSS_URL, /^https:\/\/news\.google\.com\/rss\/search\?q=/);
});

test('parseCalendar maps the weekly feed to sorted events and skips holidays and bad rows', () => {
  const ev = parseCalendar(FF);
  assert.equal(ev.length, 2);
  assert.deepEqual(ev[0], { t: U('2026-12-15T10:00:00'), title: 'German ZEW', impact: 'medium', currency: 'EUR' });
  assert.deepEqual(ev[1], { t: U('2026-12-15T13:30:00'), title: 'CPI m/m', impact: 'high', currency: 'USD' });
});

test('parseCalendar returns [] for non-JSON or non-array input', () => {
  assert.deepEqual(parseCalendar('<html>blocked</html>'), []);
  assert.deepEqual(parseCalendar('{"a":1}'), []);
  assert.deepEqual(parseCalendar(''), []);
});

test('parseRssTitles decodes CDATA and entities and caps the count', () => {
  const xml = '<?xml version="1.0"?><rss><channel><title>Google News</title>' +
    '<item><title><![CDATA[Gold slips as dollar firms]]></title><link>x</link></item>' +
    '<item><title>Fed &amp; markets: &quot;wait&quot; and &#39;see&#39;</title></item>' +
    '<item><title>Third headline</title></item></channel></rss>';
  assert.deepEqual(parseRssTitles(xml, 2), ['Gold slips as dollar firms', 'Fed & markets: "wait" and \'see\'']);
  assert.deepEqual(parseRssTitles(xml, 10).length, 3);
  assert.deepEqual(parseRssTitles('garbage', 5), []);
});

test('upcoming keeps USD high/medium events from 1h ago to N hours ahead', () => {
  const now = U('2026-12-15T12:00:00');
  const ev = [
    { t: now - 2 * H, title: 'old', impact: 'high', currency: 'USD' },
    { t: now - H, title: 'edge-past', impact: 'high', currency: 'USD' },
    { t: now + H, title: 'eur', impact: 'high', currency: 'EUR' },
    { t: now + 2 * H, title: 'low', impact: 'low', currency: 'USD' },
    { t: now + 3 * H, title: 'medium', impact: 'medium', currency: 'USD' },
    { t: now + 24 * H, title: 'edge-future', impact: 'high', currency: 'USD' },
    { t: now + 25 * H, title: 'far', impact: 'high', currency: 'USD' },
  ];
  assert.deepEqual(upcoming(ev, now, 24).map((e) => e.title), ['edge-past', 'medium', 'edge-future']);
});
