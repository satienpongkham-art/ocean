// ที่เก็บของตัวเฝ้า: สถานะเป็น JSON แบ่งหลายช่องในแท็บ state, การตั้งค่า (เฉพาะที่อนุญาต) และแถวของแท็บที่คนอ่านได้
import { withDefaults } from '../engine/config.js';

export const CHUNK = 40000;
const MIN = 60000;

export function toCells(value) {
  const s = JSON.stringify(value);
  const out = [];
  for (let i = 0; i < s.length; i += CHUNK) out.push(s.slice(i, i + CHUNK));
  return out.length ? out : [''];
}

export function fromCells(cells) {
  const s = (cells || []).join('');
  if (!s) return null;
  try { return JSON.parse(s); } catch (e) { return null; }
}

export const TABS = {
  state: ['คีย์', 'อัปเดต', 'ข้อมูล JSON (ต่อหลายช่อง)'],
  config: ['ค่า', 'ตั้งเป็น'],
  frames: ['เวลา (ไทย)', 'ทิศที่อนุญาต', 'regime', 'ตัวคูณความเสี่ยง', 'setup ที่อนุญาต', 'ดีเบต', 'ที่มา', 'หมายเหตุ', 'JSON'],
  signals: ['เวลา (ไทย)', 'id', 'เกรด', 'ทิศ', 'setup', 'ประเภทคำสั่ง', 'Entry', 'SL', 'TP1', 'TP2', 'lot', 'RR', 'คะแนน', 'JSON'],
  trades: ['id', 'เวลาเข้า (ไทย)', 'ชนิดไม้', 'ทิศ', 'lot', 'Entry', 'SL', 'TP', 'เวลาออก (ไทย)', 'ราคาออก', 'กำไร/ขาดทุน', 'planId',
    'ตามผลอัตโนมัติ', 'JSON'],
  outcomes: ['เวลาปิด (ไทย)', 'planId', 'เกรด', 'setup', 'ทิศ', 'ผล', 'R', 'JSON'],
  memory: ['เวลา (ไทย)', 'id', 'ชนิด', 'regime', 'session', 'setup', 'ทิศ', 'ข้อความ', 'R'],
  lessons: ['เวลา (ไทย)', 'ที่มา', 'บทเรียน'],
  weights: ['เวลา (ไทย)', 'น้ำหนัก analyst (JSON)'],
  metrics: ['เวลา (ไทย)', 'จำนวนสัญญาณ A', 'ชนะ %', 'expectancy (R)', 'Sharpe', 'Max DD (R)', 'Profit factor', 'สถานะ setup (JSON)'],
  trace: ['เวลา (ไทย)', 'รอบ', 'จำนวนส่วน', 'ส่วนที่ทำงาน', 'หมายเหตุ'],
};

function pad(n) { return (n < 10 ? '0' : '') + n; }
function bkk(t) {
  if (typeof t !== 'number' || !isFinite(t)) return '';
  const d = new Date(t + 420 * MIN);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}
function c(x) { return x === undefined || x === null || (typeof x === 'number' && !isFinite(x)) ? '' : x; }
function json(x) { const s = JSON.stringify(x === undefined ? null : x); return s.length > 45000 ? s.slice(0, 45000) : s; }
function r3(x) { return typeof x === 'number' && isFinite(x) ? Math.round(x * 1000) / 1000 : ''; }

export function frameRow(f) {
  return [bkk(f.createdAt), c(f.allowedSide), c(f.regime), c(f.riskMult), (f.allowedSetups || []).join(', '),
    f.debate ? c(f.debate.verdict) : '', c(f.source), (f.notes || []).join(' | '), json(f)];
}

export function signalRow(p) {
  return [bkk(p.createdAt), c(p.id), c(p.grade), c(p.side), c(p.setup), c(p.entryType), c(p.entry), c(p.sl), c(p.tp1), c(p.tp2),
    c(p.lots), r3(p.rr), r3(p.score), json(p)];
}

export function tradeRow(t) {
  return [c(t.id), bkk(t.at), c(t.kind), c(t.side), c(t.lots), c(t.entry), c(t.sl), c(t.tp), bkk(t.exitAt), c(t.exitPrice), c(t.pnl),
    c(t.planId), t.auto ? 'ใช่' : '', json(t)];
}

export function outcomeRow(rec) {
  const p = rec.plan || {}, o = rec.outcome || {};
  return [bkk(o.exitAt), c(p.id), c(p.grade), c(p.setup), c(p.side), c(o.status), r3(o.r), json(o)];
}

export function memoryRow(m) {
  const s = m.situation || {};
  return [bkk(m.at), c(m.id), c(m.kind), c(s.regime), c(s.session), c(s.setup), c(s.side), c(m.text), r3(m.r)];
}

export function lessonRow(at, lessons, source) { return [bkk(at), c(source), (lessons || []).join(' / ')]; }

export function weightsRow(at, weights) { return [bkk(at), json(weights || {})]; }

export function metricsRow(at, m, health) {
  m = m || {};
  return [bkk(at), c(m.n), r3((m.winRate || 0) * 100), r3(m.expectancy), r3(m.sharpe), r3(m.maxDrawdownR), r3(m.profitFactor), json(health || {})];
}

export function traceRow(at, kind, parts, note) { return [bkk(at), c(kind), (parts || []).length, (parts || []).join(' '), c(note)]; }

export function newState() {
  return {
    v: 1, m5: [], lastBarAt: null, lastFastAt: null, lastSlowAt: null, lastNightlyDay: null,
    frame: null, plan: null, gate: null, votes: [], factors: null,
    paper: [], memory: [], weights: {}, health: {}, tuned: {},
    calendar: { events: [], fetchedAt: null },
    ai: { offlineUntil: null, day: null, calls: 0, lastError: null },
    td: { day: null, calls: 0, lastError: null },
    notify: { sent: {}, lockFor: null, dayEndFor: null, staleAt: null, lastError: null },
    view: null, reflectQueue: [], sigUntil: {}, parts: {},
    status: { error: null, priceAgeMin: null, closed: false, lastRunAt: null },
  };
}

const NESTED = ['calendar', 'ai', 'td', 'notify', 'status'];

export function loadState(io) {
  const s = newState();
  const got = io.kv.get('state');
  if (!got || typeof got !== 'object') return s;
  for (const k of Object.keys(s)) {
    if (!(k in got)) continue;
    s[k] = NESTED.indexOf(k) >= 0 && got[k] && typeof got[k] === 'object' ? Object.assign(s[k], got[k]) : got[k];
  }
  return s;
}

export function saveState(io, s) { io.kv.set('state', s); }

// path → [type, min, max] (numbers), or a validator
const RULES = {
  equity: ['n', 1, 1e9], riskPct: ['n', 0.1, 5], brokerOffset: ['n', -1000, 1000], spread: ['n', 0, 20], slippage: ['n', 0, 20],
  commissionPerLot: ['n', 0, 100],
  dayEndReminder: function (v) { return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v); },
  slowEveryMin: function (v) { return v === 60 || v === 120; },
  'brake.maxTradesPerDay': ['i', 1, 20], 'brake.maxOpen': ['i', 1, 5], 'brake.cooldownAfterLossMin': ['n', 0, 600],
  'brake.lossStreak': ['i', 1, 10], 'brake.lossStreakPauseMin': ['n', 0, 1440], 'brake.dailyLossLockPct': ['n', 0.1, 20],
  'brake.newsBlackoutMin': ['n', 0, 180],
  'brake.allowAgainst4h': function (v) { return typeof v === 'boolean'; },
  'gate.minRR': ['n', 0.5, 5], 'grade.a': ['n', 0, 1], 'grade.b': ['n', 0, 1],
  userRules: function (v) { return typeof v === 'string' && v.length <= 2000; },
};
export const SETTINGS_KEYS = Object.keys(RULES);

function valid(path, v) {
  const r = RULES[path];
  if (typeof r === 'function') return r(v);
  if (typeof v !== 'number' || !isFinite(v) || v < r[1] || v > r[2]) return false;
  return r[0] !== 'i' || Math.floor(v) === v;
}

function flatten(obj, prefix, out) {
  for (const k of Object.keys(obj || {})) {
    const p = prefix ? prefix + '.' + k : k;
    const v = obj[k];
    if (v !== null && typeof v === 'object' && !Array.isArray(v) && !RULES[p]) flatten(v, p, out); else out.push([p, v]);
  }
  return out;
}

function setPath(obj, path, v) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) { if (!o[ks[i]] || typeof o[ks[i]] !== 'object') o[ks[i]] = {}; o = o[ks[i]]; }
  o[ks[ks.length - 1]] = v;
}

export function applySettings(cur, patch) {
  const settings = JSON.parse(JSON.stringify(cur || {}));
  const rejected = [];
  for (const pv of flatten(patch, '', [])) {
    if (RULES[pv[0]] && valid(pv[0], pv[1])) setPath(settings, pv[0], pv[1]); else rejected.push(pv[0]);
  }
  return { settings: settings, rejected: rejected };
}

export function configRows(settings) {
  return flatten(settings, '', []).filter(function (pv) { return RULES[pv[0]]; }).map(function (pv) { return [pv[0], pv[1]]; });
}

export function cfgFrom(settings, tuned) {
  const cfg = withDefaults(settings || {});
  for (const s of Object.keys(tuned || {})) cfg.setupParams[s] = Object.assign({}, cfg.setupParams[s], tuned[s]);
  return cfg;
}
