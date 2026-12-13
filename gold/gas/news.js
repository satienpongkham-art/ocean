// ข่าว: ปฏิทินเศรษฐกิจ (Forex Factory รายสัปดาห์) + หัวข้อข่าว (Google News RSS)
export const FF_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
export const RSS_URL = 'https://news.google.com/rss/search?q=gold+price+OR+federal+reserve+OR+dollar&hl=en-US&gl=US&ceid=US:en';

const H = 3600000;
const IMPACT = { High: 'high', Medium: 'medium', Low: 'low' };

export function parseCalendar(text) {
  let rows = null;
  try { rows = JSON.parse(text); } catch (e) { return []; }
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const r of rows) {
    if (!r || !IMPACT[r.impact]) continue;
    const t = Date.parse(r.date);
    if (!isFinite(t)) continue;
    out.push({ t: t, title: String(r.title || ''), impact: IMPACT[r.impact], currency: String(r.country || '') });
  }
  out.sort(function (a, b) { return a.t - b.t; });
  return out;
}

function decode(s) {
  return s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

export function parseRssTitles(xml, max) {
  const out = [];
  const items = String(xml || '').match(/<item>[\s\S]*?<\/item>/g) || [];
  for (const it of items) {
    if (out.length >= max) break;
    const m = it.match(/<title>([\s\S]*?)<\/title>/);
    if (!m) continue;
    let t = m[1].trim();
    const cd = t.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/);
    t = cd ? cd[1].trim() : decode(t);
    if (t) out.push(t);
  }
  return out;
}

export function upcoming(events, now, hours) {
  return (events || []).filter(function (e) {
    return e.currency === 'USD' && (e.impact === 'high' || e.impact === 'medium') && e.t >= now - H && e.t <= now + hours * H;
  });
}
