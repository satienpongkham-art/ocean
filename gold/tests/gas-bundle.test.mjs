import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildGas } from '../tools/build-gas.mjs';
import { DEFAULTS } from '../engine/config.js';
import { synthetic } from '../engine/synthetic.js';
import { runSlowCycle, runFastCycle } from '../engine/cycle.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const U = (s) => Date.parse(s + 'Z');

test('committed file is up to date', () => {
  const built = buildGas({ root: ROOT });
  const committed = readFileSync(join(ROOT, 'apps-script', 'GoldDesk.gs'), 'utf8');
  assert.ok(built === committed, 'GoldDesk.gs is stale — run node gold/tools/build-gas.mjs');
});

test('bundle runs the engine like the ES modules', () => {
  const src = buildGas({ root: ROOT });
  const ctxVm = {};
  vm.runInNewContext(src, ctxVm);
  const GD = ctxVm.GD;
  assert.equal(typeof GD['engine/cycle.js'].runFastCycle, 'function');
  assert.equal(ctxVm.gdVersion(), 'gold-desk');
  const up = synthetic({ seed: 11, start: U('2026-09-07T00:00:00'), segments: [{ kind: 'up', days: 40 }] });
  const grades = [];
  for (const i of [5000, 5004]) { // 5000 → a rejected C plan, 5004 → an approved A plan
    const c = { m5: up.slice(i - 3600, i + 1), now: up[i].t + 3e5, trades: [], equity: 1000, cfg: DEFAULTS,
      memory: [], weights: {}, setupHealth: {}, calendar: [] };
    const frameEs = runSlowCycle(c).frame;
    const frameVm = GD['engine/cycle.js'].runSlowCycle(c).frame;
    assert.equal(JSON.stringify(frameVm), JSON.stringify(frameEs));
    const es = runFastCycle({ ...c, frame: frameEs });
    const gs = GD['engine/cycle.js'].runFastCycle({ ...c, frame: frameEs });
    const pick = (r) => JSON.stringify({ status: r.status, plan: r.plan, gate: r.gate });
    assert.equal(pick(gs), pick(es));
    assert.ok(es.plan, 'context produced a plan at ' + i);
    grades.push(es.plan.grade);
  }
  assert.deepEqual(grades, ['C', 'A']);
});

function tempRoot(files) {
  const root = mkdtempSync(join(tmpdir(), 'gd-bundle-'));
  mkdirSync(join(root, 'gas'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, 'gas', name), text);
  return root;
}

test('rejects cycles and missing exports', () => {
  const cyc = tempRoot({
    'a.js': "import { b } from './b.js';\nexport function a() { return b(); }\n",
    'b.js': "import { a } from './a.js';\nexport function b() { return a(); }\n",
  });
  assert.throws(() => buildGas({ root: cyc }), /cycle/);
  const miss = tempRoot({
    'c.js': "import { nope } from './d.js';\nexport function c() { return nope(); }\n",
    'd.js': "export function d() { return 1; }\n",
  });
  assert.throws(() => buildGas({ root: miss }), /export/);
});
