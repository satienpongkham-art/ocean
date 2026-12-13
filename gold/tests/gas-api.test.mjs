import test from 'node:test'; import assert from 'node:assert/strict';
import { handleGet, handlePost } from '../gas/api.js';
import { selfTestReport, findChatId, REQUIRED_PROPS } from '../gas/selftest.js';
import { loadState, saveState, newState } from '../gas/store.js';
import { appendHistory } from '../gas/job.js';
import { synthetic } from '../engine/synthetic.js';
import { runSlowCycle, runFastCycle } from '../engine/cycle.js';
import { DEFAULTS } from '../engine/config.js';
import { fakeIo } from './helpers/fake-io.mjs';

const U = (s) => Date.parse(s + 'Z');
const MIN = 60000;
const SECRET = 'app-secret-123456';
const KEYS = { APP_SECRET: SECRET, TWELVEDATA_KEY: 'TD-SECRET-KEY', GEMINI_KEY: 'GEM-SECRET-KEY', TELEGRAM_TOKEN: '9:TG-SECRET', TELEGRAM_CHAT_ID: '4242' };

// A real frame, factors and grade-A plan from the engine (same context as the bundle test).
const UP = synthetic({ seed: 11, start: U('2026-09-07T00:00:00'), segments: [{ kind: 'up', days: 40 }] });
const I = 5004;
const CTX = { m5: UP.slice(I - 3600, I + 1), now: UP[I].t + 3e5, trades: [], equity: 1000, cfg: DEFAULTS, memory: [], weights: {},
  setupHealth: {}, calendar: [] };
const SLOW = runSlowCycle(CTX);
const FAST = runFastCycle({ ...CTX, frame: SLOW.frame });
const NOW = CTX.now + MIN;

function seeded(props) {
  const io = fakeIo({ props: props === undefined ? KEYS : props });
  const s = newState();
  s.frame = SLOW.frame; s.factors = FAST.factors; s.plan = FAST.plan; s.gate = FAST.gate; s.votes = FAST.votes;
  s.paper = [{ plan: FAST.plan, outcome: null, votes: FAST.votes, gate: FAST.gate,
    situation: { regime: SLOW.frame.regime, session: FAST.factors.session, setup: FAST.plan.setup, side: FAST.plan.side } }];
  s.memory = [{ id: 'l1', at: NOW - 3 * MIN, kind: 'lesson', situation: {}, text: 'รอยืนยันก่อนเข้า', r: null }];
  s.parts = { a4: { at: NOW - MIN, summary: 'x' } };
  saveState(io, s);
  return io;
}
const get = (io, params) => handleGet(params, io, NOW);
const post = (io, body, now) => handlePost({ key: SECRET, ...body }, io, now || NOW);

test('ping needs no key; everything else needs the app secret', () => {
  const io = seeded();
  assert.deepEqual(get(io, { action: 'ping' }), { ok: true, hello: 'gold-desk' });
  const bad = get(io, { action: 'state', key: 'nope' });
  assert.equal(bad.ok, false); assert.ok(!bad.error.includes(SECRET)); assert.match(bad.error, /[฀-๿]/);
  assert.equal(handlePost({ action: 'view', key: SECRET.slice(0, -1) + 'X', text: 'x' }, io, NOW).ok, false);
  const fresh = fakeIo({ props: {} });
  assert.match(get(fresh, { action: 'state', key: 'anything' }).error, /APP_SECRET/);
  assert.equal(get(io, { action: 'bogus', key: SECRET }).ok, false);
});

test('state returns the whole picture and never a secret', () => {
  const io = seeded();
  const r = get(io, { action: 'state', key: SECRET });
  assert.equal(r.ok, true);
  for (const k of ['now', 'status', 'brake', 'frame', 'plan', 'gate', 'votes', 'factors', 'view', 'signals', 'trades', 'lessons',
    'weights', 'health', 'parts', 'settings', 'cfg', 'ai', 'td', 'telegram', 'setup']) assert.ok(k in r, k);
  assert.equal(r.plan.id, FAST.plan.id);
  assert.equal(r.signals.length, 1);
  assert.deepEqual(r.lessons.map((l) => l.text), ['รอยืนยันก่อนเข้า']);
  assert.deepEqual(r.setup, { twelvedata: true, gemini: true, telegram: true });
  const json = JSON.stringify(r);
  for (const v of Object.values(KEYS)) assert.ok(!json.includes(v), 'leaked ' + v);
});

const T = (extra) => ({ id: 'm1', at: NOW - 10 * MIN, side: 'buy', lots: 0.02, entry: 3000, sl: 2990, tp: 3020, exitAt: null,
  exitPrice: null, pnl: null, planId: null, kind: 'off-plan', ...extra });

test('trade: on-plan needs a known plan; an off-plan trade counts in the brake', () => {
  const io = seeded();
  const bad = post(io, { action: 'trade', trade: T({ kind: 'on-plan', planId: 'p-unknown' }) });
  assert.equal(bad.ok, false);
  assert.equal(post(io, { action: 'trade', trade: T({ lots: 'x' }) }).ok, false);
  assert.equal(post(io, { action: 'trade', trade: T({ side: 'long' }) }).ok, false);
  const ok = post(io, { action: 'trade', trade: T() });
  assert.equal(ok.ok, true);
  assert.equal(io.kv.get('trades').length, 1);
  assert.ok(io.t.upserts.trades.m1);
  assert.equal(get(io, { action: 'state', key: SECRET }).brake.tradesToday, 1);
  const onPlan = post(io, { action: 'trade', trade: T({ id: 'm2', kind: 'on-plan', planId: FAST.plan.id }) });
  assert.equal(onPlan.ok, true);
});

test('trade: adding an exit price fills pnl and queues the trade for reflection', () => {
  const io = seeded();
  post(io, { action: 'trade', trade: T() });
  const r = post(io, { action: 'trade', trade: T({ exitAt: NOW, exitPrice: 2995 }) });
  assert.equal(r.ok, true);
  const t = io.kv.get('trades')[0];
  assert.equal(t.pnl, -10); // (2995 − 3000) × 0.02 lot × 100 oz
  assert.equal(io.kv.get('trades').length, 1);
  assert.deepEqual(loadState(io).reflectQueue, ['m1']);
  post(io, { action: 'trade', trade: T({ exitAt: NOW, exitPrice: 2996 }) });
  assert.deepEqual(loadState(io).reflectQueue, ['m1'], 'queued once');
});

test('view stores the text and a feedback memory entry', () => {
  const io = seeded();
  assert.equal(post(io, { action: 'view', text: 'วันนี้ทองน่าจะลง' }).ok, true);
  const s = loadState(io);
  assert.deepEqual(s.view, { text: 'วันนี้ทองน่าจะลง', at: NOW, reply: null });
  assert.ok(s.memory.some((m) => m.kind === 'feedback' && m.text.includes('วันนี้ทองน่าจะลง')));
  assert.equal(post(io, { action: 'view', text: '' }).ok, false);
  assert.equal(post(io, { action: 'view', text: 'x'.repeat(501) }).ok, false);
});

test('feedback on a plan goes to memory with its situation', () => {
  const io = seeded();
  assert.equal(post(io, { action: 'feedback', planId: FAST.plan.id, act: 'skip', reason: 'ข่าวใกล้' }).ok, true);
  const fb = loadState(io).memory.find((m) => m.kind === 'feedback');
  assert.match(fb.text, /skip: ข่าวใกล้/); assert.equal(fb.situation.setup, FAST.plan.setup);
  assert.equal(post(io, { action: 'feedback', planId: FAST.plan.id, act: 'maybe' }).ok, false);
});

test('closeDay turns a balance gap into an unlogged trade and updates equity', () => {
  const io = seeded();
  const first = post(io, { action: 'closeDay', balance: 1000 }, NOW - 60 * MIN);
  assert.equal(first.ok, true); assert.equal(first.unlogged, null);
  post(io, { action: 'trade', trade: T({ exitAt: NOW - 5 * MIN, exitPrice: 3010 }) }); // +20
  const r = post(io, { action: 'closeDay', balance: 970 });
  assert.equal(r.ok, true); assert.equal(r.diff, -50);
  const u = io.kv.get('trades').find((t) => t.kind === 'unlogged');
  assert.equal(u.pnl, -50);
  assert.equal(io.kv.get('settings').equity, 970);
  assert.deepEqual(io.kv.get('balance'), { value: 970, at: NOW });
  assert.equal(post(io, { action: 'closeDay', balance: -1 }).ok, false);
});

test('checkManual runs the gate and points at a matching plan', () => {
  const io = seeded();
  const r = post(io, { action: 'checkManual', side: FAST.plan.side });
  assert.equal(r.ok, true);
  assert.ok(Array.isArray(r.gate.checks) && r.gate.checks.length > 0);
  assert.ok(r.explanation.length > 0);
  assert.equal(r.matchingPlan.id, FAST.plan.id);
  const other = post(io, { action: 'checkManual', side: FAST.plan.side === 'buy' ? 'sell' : 'buy' });
  assert.equal(other.matchingPlan, null);
  assert.ok(loadState(io).memory.some((m) => m.kind === 'feedback' && /อยากเข้าไม้/.test(m.text)));
  const empty = fakeIo({ props: KEYS });
  assert.equal(post(empty, { action: 'checkManual', side: 'buy' }).ok, false);
});

test('settings are patched through the whitelist and mirrored to the config tab', () => {
  const io = seeded();
  const r = post(io, { action: 'settings', patch: { brake: { maxTradesPerDay: 2 }, secret: 'x' } });
  assert.equal(r.ok, true); assert.deepEqual(r.rejected, ['secret']);
  assert.equal(io.kv.get('settings').brake.maxTradesPerDay, 2);
  assert.deepEqual(io.t.upserts.config['brake.maxTradesPerDay'], ['brake.maxTradesPerDay', 2]);
});

test('secret saves only the allowed keys and never echoes the value', () => {
  const io = seeded({ APP_SECRET: SECRET });
  const r = post(io, { action: 'secret', name: 'TELEGRAM_CHAT_ID', value: ' 777 ' });
  assert.deepEqual(r, { ok: true, saved: 'TELEGRAM_CHAT_ID' });
  assert.equal(io.props.get('TELEGRAM_CHAT_ID'), '777');
  assert.equal(post(io, { action: 'secret', name: 'APP_SECRET', value: 'mine' }).ok, false);
  assert.equal(io.props.get('APP_SECRET'), SECRET);
  assert.equal(post(io, { action: 'secret', name: 'GEMINI_KEY', value: '' }).ok, false);
});

test('analyze runs the watcher now and returns the state', () => {
  const io = seeded({ APP_SECRET: SECRET });
  const r = post(io, { action: 'analyze' });
  assert.equal(r.ok, true);
  assert.match(r.status.error, /TWELVEDATA_KEY/);
  assert.equal(io.t.maxDepth, 1);
});

test('candles come from the stored history', () => {
  const io = seeded();
  appendHistory(io, UP.slice(0, 600));
  const r = get(io, { action: 'candles', key: SECRET, from: String(UP[100].t), to: String(UP[199].t) });
  assert.equal(r.ok, true);
  assert.equal(r.candles.length, 100);
  assert.equal(get(io, { action: 'candles', key: SECRET, from: 'x', to: '1' }).ok, false);
});

test('selfTestReport names each missing property and each failed check', () => {
  assert.deepEqual(REQUIRED_PROPS, ['TWELVEDATA_KEY', 'GEMINI_KEY', 'TELEGRAM_TOKEN', 'TELEGRAM_CHAT_ID', 'APP_SECRET']);
  const lines = selfTestReport({ props: { TWELVEDATA_KEY: true, GEMINI_KEY: false, TELEGRAM_TOKEN: false, TELEGRAM_CHAT_ID: false, APP_SECRET: true },
    td: { ok: true, detail: 'ราคาล่าสุด 3730.25' }, gemini: null, telegram: { ok: false, error: 'HTTP 401' } });
  const bad = lines.filter((l) => l.startsWith('❌'));
  for (const n of ['GEMINI_KEY', 'TELEGRAM_TOKEN', 'TELEGRAM_CHAT_ID']) assert.ok(bad.some((l) => l.includes(n)), n);
  assert.ok(lines.some((l) => l.startsWith('✅') && l.includes('TWELVEDATA_KEY')));
  assert.ok(lines.some((l) => l.startsWith('✅') && l.includes('3730.25')));
  assert.ok(bad.some((l) => l.includes('HTTP 401')));
});

test('findChatId reads the most recent chat from getUpdates', () => {
  const up = JSON.stringify({ ok: true, result: [
    { update_id: 1, message: { chat: { id: 111, type: 'private' }, text: '/start' } },
    { update_id: 2, my_chat_member: { chat: { id: 999 } } },
    { update_id: 3, message: { chat: { id: 222, type: 'private' }, text: 'hi' } },
  ] });
  assert.equal(findChatId(up), '222');
  assert.equal(findChatId('{"ok":true,"result":[]}'), null);
  assert.equal(findChatId('nope'), null);
});

test('keyed reads also work by POST, so the app never has to put APP_SECRET in a URL', () => {
  const io = seeded();
  const st = post(io, { action: 'state' });
  assert.equal(st.ok, true); assert.equal(st.plan.id, FAST.plan.id);
  appendHistory(io, UP.slice(0, 50));
  const c = post(io, { action: 'candles', from: UP[0].t, to: UP[49].t });
  assert.equal(c.ok, true); assert.equal(c.candles.length, 50);
  assert.equal(handlePost({ key: 'nope', action: 'state' }, io, NOW).ok, false);
});
