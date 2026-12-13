// a-2 Iterative tuning: try up to 12 parameter sets for one setup on the first 70% of history,
// and adopt the best only if it also beats the current set out-of-sample (last 30%) by a margin.
import { runBacktest } from './backtest.js';
import { metrics } from './performance.js';

const MAX_GRID = 12, MARGIN = 0.05;

function withParams(cfg, setup, params) {
  const sp = {};
  for (const k of Object.keys(cfg.setupParams)) sp[k] = cfg.setupParams[k];
  sp[setup] = params;
  return Object.assign({}, cfg, { setupParams: sp });
}

function score(m5, cfg, setup) {
  const rs = runBacktest({ m5: m5, cfg: cfg }).trades
    .filter(function (t) { return t.setup === setup; }).map(function (t) { return t.r; });
  return metrics(rs);
}

export function tuneSetup(o) {
  const cfg = o.cfg, setup = o.setup, grid = o.grid || [];
  if (grid.length > MAX_GRID) throw new Error('tuneSetup: grid has ' + grid.length + ' sets, max ' + MAX_GRID);
  const current = cfg.setupParams[setup];
  const k = Math.floor(o.m5.length * 0.7);
  // The test run starts warmupBars5m before the split: those bars are indicator history only, every test trade is after it.
  const train = o.m5.slice(0, k), test = o.m5.slice(Math.max(0, k - cfg.warmupBars5m));
  let best = null, runs = 0;
  for (const g of grid) {
    const params = Object.assign({}, current, g);
    const m = score(train, withParams(cfg, setup, params), setup); runs++;
    if (!best || m.expectancy > best.trainExpectancy) best = { params: params, trainExpectancy: m.expectancy, trainN: m.n };
  }
  const curTest = score(test, cfg, setup); runs++;
  let chosenTest = curTest;
  if (best) { chosenTest = score(test, withParams(cfg, setup, best.params), setup); runs++; }
  const accepted = !!best && chosenTest.expectancy > curTest.expectancy + MARGIN && chosenTest.n >= cfg.perf.minN;
  const trainBest = best ? { params: best.params, trainExpectancy: best.trainExpectancy, trainN: best.trainN,
    testExpectancy: chosenTest.expectancy, testN: chosenTest.n } : null;
  if (o.trace) {
    o.trace.log('in.backtest', 'backtest ' + runs + ' รอบ (train 70% / test 30%) สำหรับ ' + setup);
    o.trace.log('a2', accepted
      ? 'จูน ' + setup + ': ใช้ค่าใหม่ (test ' + chosenTest.expectancy.toFixed(2) + 'R เทียบ ' + curTest.expectancy.toFixed(2) + 'R)'
      : 'จูน ' + setup + ': คงค่าเดิม');
  }
  return {
    chosen: accepted ? best.params : current, current: current, trainBest: trainBest,
    testExpectancy: { current: curTest.expectancy, chosen: chosenTest.expectancy }, accepted: accepted, iterations: grid.length,
  };
}
