import test from 'node:test'; import assert from 'node:assert/strict';
import { MODELS, geminiRequest, parseGemini, toVote, toDebate, toLessons, newsPrompt, chartPrompt, sidePrompt,
  facilitatorPrompt, reflectPrompt, evidencePack, aiAllowed, aiAfter, callAi } from '../gas/ai.js';
import { DEFAULTS } from '../engine/config.js';

const U = (s) => Date.parse(s + 'Z');
const NOW = U('2026-12-15T06:00:00'); // 13:00 Bangkok
const MIN = 60000;
const VOTE_SCHEMA_KEYS = ['score', 'confidence', 'reason_th'];

const okBody = (obj) => JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(obj) }] },
  finishReason: 'STOP', index: 0 }], usageMetadata: { totalTokenCount: 700 }, modelVersion: 'gemini-3.8-flash' });
const errBody = (code, status) => JSON.stringify({ error: { code, message: 'x', status } });
const freshAi = () => ({ offlineUntil: null, day: null, calls: 0, lastError: null });

function fakeIo(answers) {
  const calls = [];
  return { calls, http: { fetch(url, opts) { calls.push({ url, opts }); const a = answers.shift(); return a || { code: 500, text: '' }; } } };
}

test('models default to the always-current flash aliases', () => {
  assert.deepEqual(MODELS, ['gemini-flash-latest', 'gemini-flash-lite-latest']);
  assert.deepEqual(DEFAULTS.ai, { maxCallsPerDay: 150, offlineMin: 15 });
});

test('geminiRequest puts the key in a header and asks for schema JSON', () => {
  const p = newsPrompt([], [], NOW);
  const r = geminiRequest({ model: 'gemini-flash-latest', key: 'GKEY', parts: p.parts, schema: p.schema });
  assert.equal(r.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent');
  assert.doesNotMatch(r.url, /GKEY/);
  assert.deepEqual(r.headers, { 'x-goog-api-key': 'GKEY', 'Content-Type': 'application/json' });
  const body = JSON.parse(r.payload);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.equal(body.generationConfig.temperature, 0.2);
  assert.deepEqual(Object.keys(body.generationConfig.responseSchema.properties).sort(), VOTE_SCHEMA_KEYS.slice().sort());
  assert.equal(body.contents[0].role, 'user');
});

test('parseGemini reads JSON text and classifies failures', () => {
  const ok = parseGemini(200, okBody({ score: -0.45, confidence: 0.75, reason_th: 'ดอลลาร์แข็ง' }));
  assert.deepEqual(ok, { ok: true, value: { score: -0.45, confidence: 0.75, reason_th: 'ดอลลาร์แข็ง' } });
  const lim = parseGemini(429, errBody(429, 'RESOURCE_EXHAUSTED'));
  assert.equal(lim.ok, false); assert.equal(lim.retryable, true); assert.equal(lim.modelGone, false);
  const gone = parseGemini(404, errBody(404, 'NOT_FOUND'));
  assert.equal(gone.ok, false); assert.equal(gone.modelGone, true);
  const s500 = parseGemini(503, '');
  assert.equal(s500.retryable, true);
  const bad = parseGemini(200, JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not json {' }] } }] }));
  assert.equal(bad.ok, false); assert.equal(bad.retryable, false);
  const blocked = parseGemini(200, JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }));
  assert.equal(blocked.ok, false);
  for (const r of [lim, gone, s500, bad, blocked]) assert.ok(typeof r.error === 'string' && r.error.length > 0);
});

test('toVote clamps, keeps only safe fields and rejects bad shapes', () => {
  const v = toVote('news', { score: 3, confidence: -1, reason_th: 'x', entry: 2000, sl: 1990, lots: 5 });
  assert.deepEqual(v, { agent: 'news', score: 1, confidence: 0, reason: 'x', source: 'ai' });
  assert.equal(toVote('news', { score: 'a', confidence: 1 }), null);
  assert.equal(toVote('news', { score: 0.2 }), null);
  assert.equal(toVote('news', null), null);
  assert.equal(toVote('chart', { score: 0.1, confidence: 0.5, reason_th: 'y'.repeat(500) }).reason.length, 300);
  assert.equal(toVote('chart', { score: 0.1, confidence: 0.5 }).reason, '');
});

test('toDebate accepts only the three verdicts and short string cases', () => {
  assert.equal(toDebate({ verdict: 'buy' }), null);
  assert.equal(toDebate(null), null);
  const d = toDebate({ verdict: 'short', longCase: ['a', 2, 'b'], shortCase: ['c', 'd', 'e', 'f', 'g', 'h'], tp: 1, viewReply: 'ไม่เห็นด้วย' });
  assert.deepEqual(d, { verdict: 'short', longCase: ['a', 'b'], shortCase: ['c', 'd', 'e', 'f', 'g'], source: 'ai', viewReply: 'ไม่เห็นด้วย' });
  assert.deepEqual(toDebate({ verdict: 'no-trade' }), { verdict: 'no-trade', longCase: [], shortCase: [], source: 'ai' });
});

test('toLessons keeps up to 3 short non-empty strings', () => {
  assert.deepEqual(toLessons({ lessons_th: ['a', '', 'b', 'c', 'd', 5] }), ['a', 'b', 'c']);
  assert.equal(toLessons({ lessons_th: [] }), null);
  assert.equal(toLessons({ lessons_th: 'x' }), null);
  assert.equal(toLessons({ lessons_th: ['z'.repeat(300)] })[0].length, 200);
});

const F = { price: 3730.25, trend4h: 1, trend1h: -1, adx4h: 24.4, rsi15: 55.2, atrPct1h: 0.62, session: 'london',
  nearestBelow: { price: 3720, distAtr15: 0.8 }, nearestAbove: null, levels: [3700, 3720, 3750] };
const VOTES = [{ agent: 'trend', score: 0.6, confidence: 0.8, reason: 'EMA เรียงขึ้น', source: 'rules' }];
const EVENTS = [{ t: NOW + 90 * MIN, title: 'CPI m/m', impact: 'high', currency: 'USD' }];

test('every prompt forbids prices, levels and lots and asks for Thai', () => {
  const pack = evidencePack(F, { regime: 'bull' }, VOTES, EVENTS, '');
  const all = [newsPrompt(EVENTS, ['Gold slips'], NOW), chartPrompt(F.levels), sidePrompt('long', pack), sidePrompt('short', pack),
    facilitatorPrompt(pack, ['a'], ['b'], null), reflectPrompt({ trades: 1 })];
  for (const p of all) {
    const text = p.parts.map((x) => x.text || '').join('\n');
    assert.match(text, /Never output prices/); assert.match(text, /ห้ามระบุราคา/); assert.match(text, /Thai/);
    assert.equal(p.schema.type, 'OBJECT'); assert.equal(typeof p.check, 'function');
  }
  assert.match(all[0].parts[0].text, /CPI m\/m/); assert.match(all[0].parts[0].text, /14:30/); // Bangkok time
  assert.match(all[0].parts[0].text, /Gold slips/);
});

test('evidencePack summarises factors, votes, events and the user rules', () => {
  const s = evidencePack(F, { regime: 'bull' }, VOTES, EVENTS, 'ไม่เทรดวันศุกร์หลังสามทุ่ม');
  for (const bit of ['3730.25', 'bull', 'london', 'EMA เรียงขึ้น', 'CPI m/m', 'ไม่เทรดวันศุกร์หลังสามทุ่ม', '3720']) assert.ok(s.includes(bit), bit);
  assert.doesNotMatch(s, /undefined|NaN/);
  const bare = evidencePack({ price: 1 }, 'range', [], [], '');
  assert.doesNotMatch(bare, /undefined|NaN/);
});

test('facilitator answers the user view and keeps the analysts cases', () => {
  const p = facilitatorPrompt('pack', ['up1'], ['down1'], 'วันนี้ทองน่าจะลง');
  assert.match(p.parts[0].text, /วันนี้ทองน่าจะลง/);
  assert.ok(p.schema.properties.viewReply_th);
  const d = p.check({ verdict: 'long', viewReply_th: 'หลักฐานยังเป็นขาขึ้น', entry: 1 });
  assert.deepEqual(d, { verdict: 'long', longCase: ['up1'], shortCase: ['down1'], source: 'ai', viewReply: 'หลักฐานยังเป็นขาขึ้น' });
  const plain = facilitatorPrompt('pack', [], [], null);
  assert.equal(plain.schema.properties.viewReply_th, undefined);
  assert.equal(plain.check({ verdict: 'long', viewReply_th: 'x' }).viewReply, undefined);
});

test('callAi falls back to the next model only when a model is gone', () => {
  const io = fakeIo([{ code: 404, text: errBody(404, 'NOT_FOUND') }, { code: 200, text: okBody({ score: 0.5, confidence: 0.9, reason_th: 'ok' }) }]);
  const r = callAi(io, 'GKEY', freshAi(), NOW, DEFAULTS, newsPrompt([], [], NOW));
  assert.equal(io.calls.length, 2);
  assert.match(io.calls[0].url, /gemini-flash-latest/); assert.match(io.calls[1].url, /gemini-flash-lite-latest/);
  assert.deepEqual(r.value, { agent: 'news', score: 0.5, confidence: 0.9, reason: 'ok', source: 'ai' });
  assert.equal(r.ai.calls, 2); assert.equal(r.ai.offlineUntil, null);
});

test('callAi goes offline for 15 minutes after a 429 and makes no calls meanwhile', () => {
  const io = fakeIo([{ code: 429, text: errBody(429, 'RESOURCE_EXHAUSTED') }]);
  const r = callAi(io, 'GKEY', freshAi(), NOW, DEFAULTS, newsPrompt([], [], NOW));
  assert.equal(io.calls.length, 1); assert.equal(r.value, null);
  assert.equal(r.ai.offlineUntil, NOW + 15 * MIN);
  assert.ok(r.ai.lastError && !r.ai.lastError.includes('GKEY'));
  const again = callAi(io, 'GKEY', r.ai, NOW + 5 * MIN, DEFAULTS, newsPrompt([], [], NOW));
  assert.equal(io.calls.length, 1); assert.equal(again.value, null);
  assert.equal(aiAllowed(r.ai, NOW + 15 * MIN, DEFAULTS), true);
});

test('a malformed or price-only answer counts as a failure', () => {
  const io = fakeIo([{ code: 200, text: okBody({ entry: 3700, sl: 3690 }) }]);
  const r = callAi(io, 'GKEY', freshAi(), NOW, DEFAULTS, newsPrompt([], [], NOW));
  assert.equal(r.value, null); assert.equal(r.ai.offlineUntil, NOW + 15 * MIN);
});

test('the daily budget stops calls at 150 and resets on the next trading day', () => {
  let ai = freshAi();
  ai = aiAfter(ai, NOW, { ok: true }, DEFAULTS);
  assert.equal(ai.calls, 1); assert.ok(ai.day > 0);
  ai = { ...ai, calls: 150 };
  assert.equal(aiAllowed(ai, NOW, DEFAULTS), false);
  const io = fakeIo([]);
  assert.equal(callAi(io, 'K', ai, NOW, DEFAULTS, newsPrompt([], [], NOW)).value, null);
  assert.equal(io.calls.length, 0);
  assert.equal(aiAllowed(ai, NOW + 24 * 60 * MIN, DEFAULTS), true);
  const next = aiAfter(ai, NOW + 24 * 60 * MIN, { ok: true }, DEFAULTS);
  assert.equal(next.calls, 1);
});

test('callAi sends chart images as inline PNG parts', () => {
  const io = fakeIo([{ code: 200, text: okBody({ score: 0.1, confidence: 0.4, reason_th: 'กรอบ' }) }]);
  const r = callAi(io, 'K', freshAi(), NOW, DEFAULTS, chartPrompt([1, 2]), ['AAAA', 'BBBB']);
  const body = JSON.parse(io.calls[0].opts.payload);
  const inline = body.contents[0].parts.filter((p) => p.inlineData);
  assert.deepEqual(inline.map((p) => p.inlineData), [{ mimeType: 'image/png', data: 'AAAA' }, { mimeType: 'image/png', data: 'BBBB' }]);
  assert.equal(r.value.agent, 'chart');
});
