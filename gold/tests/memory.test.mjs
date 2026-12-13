import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS, withDefaults } from '../engine/config.js';
import { remember, recallSimilar } from '../engine/memory.js';
import { explainPlan, explainGate, applyFeedback } from '../engine/human.js';
import { reflectDay } from '../engine/reflect.js';

const sit = (regime, session, setup, side) => ({ regime, session, setup, side });
const mem = (id, at, s, r) => ({ id, at, kind: 'outcome', situation: s, text: id, r });

test('remember appends and caps by dropping the oldest', () => {
  const cfg = withDefaults({ memoryCap: 2 });
  let m = [];
  m = remember(m, mem('a', 1, sit('bull', 'asia', null, null), null), cfg);
  m = remember(m, mem('b', 2, sit('bull', 'asia', null, null), null), cfg);
  const m3 = remember(m, mem('c', 3, sit('bull', 'asia', null, null), null), cfg);
  assert.deepEqual(m3.map(x => x.id), ['b', 'c']);
  assert.equal(m.length, 2, 'input not mutated');
});
test('recallSimilar ranks by similarity then recency and drops weak matches', () => {
  const q = sit('bull', 'london', 'breakout', 'buy');
  const m = [
    mem('regimeOnly-old', 1, sit('bull', 'asia', 'rangeFade', 'sell'), 1),     // 2
    mem('full', 2, sit('bull', 'london', 'breakout', 'buy'), 1),               // 6
    mem('sideSession', 3, sit('bear', 'london', 'rangeFade', 'buy'), 1),       // 2
    mem('none', 4, sit('bear', 'asia', 'rangeFade', 'sell'), 1),               // 0
    mem('session', 5, sit('range', 'london', 'trendPullback', 'sell'), 1),     // 1
  ];
  assert.deepEqual(recallSimilar(m, q, 5).map(x => x.id), ['full', 'sideSession', 'regimeOnly-old']);
  assert.equal(recallSimilar(m, q, 1).length, 1);
});
test('explainPlan covers grade, regime, debate, top votes, failed rules and broker prices', () => {
  const plan = { grade: 'B', side: 'buy', setup: 'breakout', entryType: 'stop', entry: 2000, sl: 1997, tp1: 2004.5, tp2: 2007.5,
    lots: 0.03, reason: 'ราคาจ่อกรอบบน', score: 0.5 };
  const gate = { approved: false, checks: [{ rule: 'news', ok: false, detail: 'อยู่ในช่วงห้ามเข้า ข่าว CPI' }, { rule: 'rr', ok: true, detail: 'RR 1.50' }] };
  const votes = [{ agent: 'trend', score: 0.8, confidence: 1, reason: 'เทรนด์ขึ้น' }, { agent: 'news', score: 0, confidence: 1, reason: 'ข่าว CPI' },
    { agent: 'momentum', score: 0.4, confidence: 0.5, reason: 'โมเมนตัมขึ้น' }, { agent: 'chart', score: -0.1, confidence: 0.5, reason: 'กราฟปนกัน' }];
  const frame = { regime: 'bull', debate: { verdict: 'long' } };
  const lines = explainPlan(plan, gate, votes, frame, withDefaults({ brokerOffset: 0.5 }));
  const text = lines.join('\n');
  assert.match(text, /เกรด B/); assert.match(text, /ขาขึ้น/); assert.match(text, /Buy/);
  assert.match(text, /เทรนด์ขึ้น/); assert.match(text, /ข่าว CPI/);
  assert.match(text, /2000\.50/); assert.match(text, /1997\.50/);
  assert.doesNotMatch(text, /RR 1\.50/);
  assert.deepEqual(explainGate(gate), ['ไม่ผ่าน: อยู่ในช่วงห้ามเข้า ข่าว CPI']);
});
test('applyFeedback stores the user feedback in memory', () => {
  const m = applyFeedback([], { planId: 'p1', action: 'skip', reason: 'ข่าวใกล้', at: 9, situation: sit('bull', 'ny', 'breakout', 'buy') }, DEFAULTS);
  assert.equal(m.length, 1); assert.equal(m[0].kind, 'feedback'); assert.match(m[0].text, /skip/); assert.match(m[0].text, /ข่าวใกล้/);
  assert.equal(m[0].r, null);
});
test('reflectDay splits on-plan, off-plan, unlogged and writes Thai lessons', () => {
  const t = (kind, pnl, exitAt) => ({ id: kind + exitAt, at: exitAt - 10, kind, pnl, exitAt: kind === 'unlogged' ? null : exitAt });
  const trades = [t('on-plan', 12, 100), t('off-plan', -10, 200), t('off-plan', -20, 300), { ...t('unlogged', -35.5, 400), at: 400 },
    t('off-plan', -99, 5000)];
  const paper = [{ plan: { grade: 'A' }, outcome: { exitAt: 150, r: 1.5 } }, { plan: { grade: 'B' }, outcome: { exitAt: 150, r: -1 } },
    { plan: { grade: 'A' }, outcome: { exitAt: 250, r: -1 } }];
  const r = reflectDay({ trades, paper, from: 0, to: 1000 });
  assert.deepEqual(r.onPlan, { n: 1, pnl: 12 }); assert.deepEqual(r.offPlan, { n: 2, pnl: -30 }); assert.deepEqual(r.unlogged, { n: 1, pnl: -35.5 });
  assert.deepEqual(r.paperA, { n: 2, sumR: 0.5 });
  assert.deepEqual(r.lessons, ['ไม้นอกแผน 2 ไม้ รวม −$30.00', 'ไม้ตามแผนทำได้ดีกว่าไม้นอกแผน', 'มีไม้ที่ไม่ได้บันทึก −$35.50',
    'สัญญาณเกรด A วันนี้ 2 ครั้ง รวม 0.5R']);
  assert.equal(r.source, 'rules');
});
