# Gold Desk — Plan 1 of 3: Engine & Backtest Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the pure-JavaScript "brain" of Gold Desk (all 26 taxonomy parts, rule-based stand-ins for the LLM parts), a nightly adaptation pass, and a Node backtest CLI. All of it is testable in Node with no network.

**Architecture:**
- Pure ES-module functions live in `gold/engine/`. Time, config and state are always passed in, never read from globals.
- Three entry points:
  - `runSlowCycle`: 4H/1H, regime, debate → frame
  - `runFastCycle`: 5m/15m, votes, setups, gate → plan
  - `runNightly`: outcomes, reflection, reward, performance, tuning
- Every module logs to a shared trace, so coverage of the 26 parts can be checked.
- LLM-backed parts (news, chart reader, debate, reflection) have rule stand-ins with the same output shape. Plan 2 injects real AI outputs into the same slots.

**Tech Stack:**
- Node 22
- Plain JavaScript ES modules
- `node:test` + `node:assert/strict`
- No npm dependencies

**Spec:** `docs/superpowers/specs/2026-12-13-gold-desk-design.md`

**Later plans (not in this one):**
- Plan 2: Apps Script watcher, data/LLM adapters, Telegram, Sheet storage, GAS bundle
- Plan 3: mobile PWA screens

## Global Constraints

- All engine code goes under `gold/engine/`, its tests under `gold/tests/`, and tools under `gold/tools/`. Never modify Advisor Desk files (`index.html`, `js/`, `css/`, `data/`, `sw.js`, root `tests/`, `apps-script/Code.gs`).
- Engine functions are pure. No `Date.now()`, `Math.random()`, `fetch`, DOM or Node built-ins inside `gold/engine/`; time (`now`, ms UTC epoch) and seeds are parameters.
- The syntax must survive the Plan 2 Apps Script bundler:
  - imports only in the form `import { a, b } from './x.js';`
  - exports only as `export function` / `export const`
  - no `?.`, `??`, `#private`, top-level `await`, or default exports
- Prices are bid prices in USD per oz. `spread`, `slippage`, SL and TP distances are in price units ($).
- Time handling:
  - display timezone offset is `+420` min (Asia/Bangkok, no DST)
  - the trading day starts at **05:00** local
  - `isMarketOpen` and `sessionOf` use the UTC hours in Task 1; DST is ignored, documented.
- Brake defaults are copied verbatim from spec 6.5:
  - `maxTradesPerDay 3`, `maxOpen 1`
  - `cooldownAfterLossMin 30`, `lossStreak 2 → pause 120 min`
  - `dailyLossLockPct 2`, `newsBlackoutMin 30`
  - no trading against 4H, `riskPct 1`
- Gate: `RR ≥ 1.5` (TP1 vs SL).
- Outcome tracking: if SL and TP are both touched in the same bar → **SL**.
- LLM outputs may only set direction/opinion/veto and text. Entry, SL, TP and lots always come from engine math.
- User-facing strings (reasons, lessons, explanations) are Thai.
- Run all gold tests with `node --test gold/tests/*.test.mjs`.
- No new dependencies. No `package.json` changes.

## Review Focus

1. **Gaps from market closures:** the weekend (Fri 21:00 → Sun 22:00 UTC) and the daily 21:00–22:00 UTC break. Resampled 15m/1H/4H bars must not span a closed period, and a trade that gaps through SL exits at the gap-open price (worse than SL), not at SL. Tests: Task 1 (`resample does not bridge weekend`), Task 13 (`gap through SL exits at open`).
2. **Too little history at startup** (fewer than `cfg.warmupBars5m` bars): the fast and slow cycles return `{status:'insufficient-data'}` with no NaN anywhere. Test: Task 12.
3. **Lot rounds below `minLot`** (small account, wide SL): no plan with 0 lots. The gate rejects with rule `minLot`. Test: Task 9.
4. **Trading-day boundary at 05:00 BKK:** a loss closed at 04:59 belongs to the previous day, and a daily lock lifts at 05:00. Test: Task 8.
5. **Off-plan and `unlogged` trades** count toward every cap (trade count and loss). An `unlogged` reconciliation entry counts as 1 trade. Test: Task 8.

---

## File Structure

| File | Responsibility |
|---|---|
| `gold/engine/config.js` | `DEFAULTS`, `withDefaults(partial)` |
| `gold/engine/market.js` | `isMarketOpen`, `sessionOf`, `dayStart` |
| `gold/engine/candles.js` | `normalize`, `resample`, `closedOnly`, `buildBars` |
| `gold/engine/synthetic.js` | seeded synthetic XAUUSD 5m generator (tests + demo) |
| `gold/engine/trace.js` | `PARTS` (26 ids), `createTrace`, `coverage` |
| `gold/engine/bus.js` | b-1 blackboard for direct agent messages |
| `gold/engine/indicators.js` | sma, ema, rsi, atr, adx, bollinger, swings, levels, percentileRank |
| `gold/engine/factors.js` | `computeFactors(bars)` |
| `gold/engine/regime.js` | c-5 `detectRegime` |
| `gold/engine/analysts.js` | rule analysts + news/chart/kb stand-ins → `Vote` |
| `gold/engine/aggregate.js` | b-2 `aggregate` |
| `gold/engine/setups.js` | 4 setup detectors → `Candidate[]` |
| `gold/engine/debate.js` | b-3 `debateStandIn` |
| `gold/engine/frame.js` | `buildFrame` (hierarchy top: 4H/1H → allowed side/setups) |
| `gold/engine/sizing.js` | `positionSize` |
| `gold/engine/brake.js` | `brakeState` from trades |
| `gold/engine/gate.js` | b-5 `gate` |
| `gold/engine/select.js` | b-4 `scoreCandidate`, `selectTop`, `gradeOf` |
| `gold/engine/planner.js` | a-4 `planSteps`, `slowDue` |
| `gold/engine/cycle.js` | `runSlowCycle`, `runFastCycle` (a-1, a-3) |
| `gold/engine/outcome.js` | `trackOutcome`, `pnlOf` |
| `gold/engine/reconcile.js` | `reconcileDay` |
| `gold/engine/memory.js` | c-1 `remember`, `recallSimilar` |
| `gold/engine/human.js` | a-5 `explainPlan`, `explainGate`, `applyFeedback` |
| `gold/engine/reflect.js` | c-2 `reflectDay` (rule stand-in) |
| `gold/engine/reward.js` | c-3 `updateWeights` |
| `gold/engine/performance.js` | c-4 `metrics`, `pearson`, `setupHealth` |
| `gold/engine/backtest.js` | `runBacktest`, `runAblation`, `NEUTRAL` behaviours, `MINIMAL_PARTS` |
| `gold/engine/tune.js` | a-2 `tuneSetup` |
| `gold/engine/nightly.js` | `runNightly` |
| `gold/engine/csv.js` | `parseCandlesCsv` |
| `gold/tools/backtest-cli.mjs` | CLI over `runBacktest` / `runAblation` |
| `gold/README.md` | what Gold Desk is, how to run tests and the CLI |

## Shared Types (used across tasks)

```text
Candle      { t:number /*bar open, ms UTC*/, o:number, h:number, l:number, c:number }
Bars        { m5:Candle[], m15:Candle[], h1:Candle[], h4:Candle[] }      // closed bars only
Cfg         = DEFAULTS shape (Task 1)
CalEvent    { t:number, title:string, impact:'high'|'medium'|'low', currency:string }
Vote        { agent:string, score:number /*-1..1*/, confidence:number /*0..1*/, reason:string, source:'rules'|'ai' }
Regime      { regime:'bull'|'bear'|'range'|'highvol', adx:number, atrPct:number, trend4h:-1|0|1 }
Debate      { verdict:'long'|'short'|'no-trade', longCase:string[], shortCase:string[], source:'rules'|'ai' }
Frame       { allowedSide:'buy'|'sell'|'both'|'none', regime:string, riskMult:number, allowedSetups:string[],
              blackouts:{from:number,to:number,title:string}[], votes:{news:Vote,chart:Vote}, debate:Debate,
              notes:string[], createdAt:number, expiresAt:number, source:'rules'|'ai' }
Candidate   { setup:string, side:'buy'|'sell', entryType:'market'|'limit'|'stop', entry:number, sl:number,
              tp1:number, tp2:number, strength:number /*0..1*/, reason:string }
Plan        Candidate & { id:string, createdAt:number, validUntil:number, lots:number, riskAmount:number,
              rr:number, score:number, grade:'A'|'B'|'C', explanation:string[] }
Trade       { id:string, at:number, side:'buy'|'sell'|null, lots:number, entry:number|null, sl:number|null,
              tp:number|null, exitAt:number|null, exitPrice:number|null, pnl:number|null,
              planId:string|null, kind:'on-plan'|'off-plan'|'unlogged' }
BrakeState  { dayStart:number, tradesToday:number, openCount:number, pnlToday:number, lossTodayPct:number,
              lossStreak:number, lastLossAt:number|null, pausedUntil:number|null, locked:boolean,
              lockReason:'dailyLoss'|'maxTrades'|null, lockedUntil:number|null }
GateResult  { approved:boolean, checks:{rule:string, ok:boolean, detail:string}[] }
Outcome     { status:'pending'|'open'|'tp'|'sl'|'expired', fillAt:number|null, fillPrice:number|null,
              exitAt:number|null, exitPrice:number|null, r:number|null, tp2Reached:boolean }
MemEntry    { id:string, at:number, kind:'signal'|'gate'|'feedback'|'outcome'|'lesson',
              situation:{regime:string, session:string, setup:string|null, side:string|null},
              text:string, r:number|null }
```

---

### Task 1: Config, market clock, candles, synthetic data

**Files:**
- Create: `gold/engine/config.js`, `gold/engine/market.js`, `gold/engine/candles.js`, `gold/engine/synthetic.js`
- Test: `gold/tests/basics.test.mjs`

**Interfaces:**
- Produces:
  - `DEFAULTS`, `withDefaults(partial:object) -> Cfg` (deep merge of nested objects)
  - `isMarketOpen(t:number) -> boolean`
  - `sessionOf(t:number) -> 'asia'|'london'|'ny'|'off'`
  - `dayStart(t:number, cfg:Cfg) -> number` (UTC ms of the 05:00-local boundary at or before `t`)
  - `normalize(candles) -> Candle[]` (sort by `t`, drop duplicate `t` keeping the last, drop bars with non-finite OHLC)
  - `resample(m5:Candle[], minutes:15|60|240) -> Candle[]`
  - `closedOnly(candles, now:number, tfMin:number) -> Candle[]` (keep bars with `t + tfMin*60000 <= now`)
  - `buildBars(m5raw, now) -> Bars`
  - `synthetic({seed, start, segments:[{kind:'up'|'down'|'range'|'volatile', days:number}], base?:number}) -> Candle[]`

`DEFAULTS` (exact values):

```js
export const DEFAULTS = {
  symbol: 'XAUUSD', tzOffsetMin: 420, dayStartHour: 5, dayEndReminder: '23:00',
  equity: 1000, currency: 'USD', riskPct: 1, contractSize: 100, minLot: 0.01, lotStep: 0.01,
  spread: 0.30, slippage: 0.10, commissionPerLot: 0, brokerOffset: 0, reconcileTolerance: 1,
  brake: { maxTradesPerDay: 3, maxOpen: 1, cooldownAfterLossMin: 30, lossStreak: 2,
           lossStreakPauseMin: 120, dailyLossLockPct: 2, newsBlackoutMin: 30, allowAgainst4h: false },
  gate: { minRR: 1.5, slAtrMin: 0.5, slAtrMax: 4 },
  grade: { a: 0.6, b: 0.35 },            // initial; Task 15 CLI reports distribution for retuning
  plan: { validBars15m: 3 },
  setupParams: {
    trendPullback:   { slAtr: 1.5, tp1R: 1.5, tp2R: 2.5 },
    breakout:        { lookback: 20, slAtr: 1.2, tp1R: 1.5, tp2R: 2.5 },
    rangeFade:       { bbStd: 2, slAtr: 1.0, tp1R: 1.5, tp2R: 2.0 },
    sessionBreakout: { slAtr: 1.2, tp1R: 1.5, tp2R: 2.5 },
  },
  reward: { lr: 0.05, min: 0.2, max: 3 },
  perf: { window: 20, minN: 10, pauseExpectancyR: -0.1 },
  regime: { highVolPct: 0.9, adxTrend: 20 },
  slowEveryMin: 60, kTop: 1, lookback: 300, warmupBars5m: 2600, memoryCap: 2000,
};
```

Market clock rules (UTC):
- closed from Fri 21:00 to Sun 22:00
- daily break 21:00–22:00 Mon–Thu
- `sessionOf`: asia `[23,7)`, london `[7,12)`, ny `[12,21)`, else `off`

`resample` aligns buckets to UTC multiples of the timeframe. It skips buckets with no source bars and never creates a bar whose `t` falls inside a closed period.

`synthetic` behaviour:
- emits 5m bars only while `isMarketOpen`
- uses mulberry32 seeded RNG
- per-bar drift and volatility by kind: `up` +0.04/bar σ0.6, `down` −0.04/bar σ0.6, `range` mean-reverting to the segment start, σ0.6, `volatile` σ2.4
- default `base` 2000

- [ ] **Step 1: Write the failing tests**

```js
// gold/tests/basics.test.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS, withDefaults } from '../engine/config.js';
import { isMarketOpen, sessionOf, dayStart } from '../engine/market.js';
import { normalize, resample, closedOnly } from '../engine/candles.js';
import { synthetic } from '../engine/synthetic.js';
const U = (s) => Date.parse(s + 'Z');

test('withDefaults deep-merges', () => {
  const c = withDefaults({ brake: { maxTradesPerDay: 5 } });
  assert.equal(c.brake.maxTradesPerDay, 5); assert.equal(c.brake.cooldownAfterLossMin, 30);
  assert.equal(DEFAULTS.brake.maxTradesPerDay, 3);
});
test('market hours', () => {
  assert.equal(isMarketOpen(U('2026-12-11T20:55:00')), true);   // Fri
  assert.equal(isMarketOpen(U('2026-12-11T21:00:00')), false);
  assert.equal(isMarketOpen(U('2026-12-13T21:59:00')), false);  // Sun
  assert.equal(isMarketOpen(U('2026-12-13T22:00:00')), true);
  assert.equal(isMarketOpen(U('2026-12-15T21:30:00')), false);  // Tue break
  assert.equal(sessionOf(U('2026-12-15T08:00:00')), 'london');
  assert.equal(sessionOf(U('2026-12-15T23:30:00')), 'asia');
});
test('dayStart is 05:00 Bangkok', () => {
  assert.equal(dayStart(U('2026-12-15T21:59:00'), DEFAULTS), U('2026-12-14T22:00:00')); // 04:59 BKK
  assert.equal(dayStart(U('2026-12-15T22:00:00'), DEFAULTS), U('2026-12-15T22:00:00')); // 05:00 BKK
});
test('normalize sorts and dedupes', () => {
  const a = { t: 2, o: 1, h: 1, l: 1, c: 1 }, b = { t: 1, o: 1, h: 1, l: 1, c: 1 }, b2 = { ...b, c: 9 };
  assert.deepEqual(normalize([a, b, b2, { t: 3, o: NaN, h: 1, l: 1, c: 1 }]).map(x => [x.t, x.c]), [[1, 9], [2, 1]]);
});
test('resample 15m OHLC and closedOnly', () => {
  const t0 = U('2026-12-15T10:00:00');
  const m5 = [0, 1, 2].map(i => ({ t: t0 + i * 3e5, o: 10 + i, h: 20 + i, l: 5 - i, c: 11 + i }));
  const [b] = resample(m5, 15);
  assert.deepEqual(b, { t: t0, o: 10, h: 22, l: 3, c: 13 });
  assert.equal(closedOnly([b], t0 + 14 * 6e4, 15).length, 0);
  assert.equal(closedOnly([b], t0 + 15 * 6e4, 15).length, 1);
});
test('resample does not bridge weekend', () => {
  const m5 = synthetic({ seed: 1, start: U('2026-12-10T00:00:00'), segments: [{ kind: 'range', days: 6 }] });
  for (const b of resample(m5, 240)) assert.equal(isMarketOpen(b.t), true);
});
test('synthetic is deterministic and only in market hours', () => {
  const s = { seed: 7, start: U('2026-12-14T00:00:00'), segments: [{ kind: 'up', days: 3 }] };
  assert.deepEqual(synthetic(s), synthetic(s));
  const m5 = synthetic(s); assert.ok(m5.length > 700);
  assert.ok(m5.every(b => isMarketOpen(b.t) && b.h >= Math.max(b.o, b.c) && b.l <= Math.min(b.o, b.c)));
  assert.ok(m5.at(-1).c > m5[0].o);
});
```

- [ ] **Step 2: Run** `node --test gold/tests/basics.test.mjs`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement** the four modules with the signatures above. `buildBars(m5raw, now)` = `normalize`, then `closedOnly` on m5 (5 min), then resample to 15/60/240, each passed through `closedOnly` at its own timeframe.
- [ ] **Step 4: Run** `node --test gold/tests/basics.test.mjs`. Expected: all PASS.
- [ ] **Step 5: Commit**

```bash
git add gold/engine/config.js gold/engine/market.js gold/engine/candles.js gold/engine/synthetic.js gold/tests/basics.test.mjs
git commit -m "gold: config, market clock, candles, synthetic data"
```

---

### Task 2: Trace (26 parts) and direct-message bus (b-1)

**Files:**
- Create: `gold/engine/trace.js`, `gold/engine/bus.js`
- Test: `gold/tests/trace.test.mjs`

**Interfaces:**
- Produces:
  - `PARTS: string[]` exactly, in this order:

    ```text
    in.text in.ohlcv in.chart in.kb in.quant in.backtest
    a1 a2 a3 a4 a5
    b1 b2 b3 b4 b5
    c1 c2 c3 c4 c5
    out.factors out.signals out.weights out.orders out.risk
    ```

  - `PART_LABELS: {[id]: string}` Thai label + figure name, e.g. `'b3': 'ดีเบต (b-3 Debate)'`
  - `createTrace(now) -> { log(part, summary, data?), entries: {part, at, summary, data}[] }`. `log` throws on an unknown part id.
  - `coverage(entries) -> {[part]: number}`: every id is present, 0 when unused
  - `createBus(trace) -> { post(from, to, text), inbox(agent) -> {from, text}[] }`. Every `post` also logs part `b1`.

- [ ] **Step 1: Write the failing tests**: `PARTS.length === 26` with no duplicates; `log('zz')` throws; `coverage` counts; `bus.post('risk','alpha','ATR สูง')` makes `inbox('alpha')` return that message, `inbox('trader')` returns `[]`, and `coverage(trace.entries).b1 === 1`.
- [ ] **Step 2: Run** `node --test gold/tests/trace.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `trace.js` and `bus.js`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: trace of 26 parts and b-1 message bus"` (add both modules and the test).

---

### Task 3: Indicators (Quant Tools)

**Files:**
- Create: `gold/engine/indicators.js`
- Test: `gold/tests/indicators.test.mjs`

**Interfaces:**
- Produces (all return arrays aligned to input length, with `NaN` until warm unless noted):
  - `sma(xs, n)`
  - `ema(xs, n)`: seeded with the SMA of the first n values
  - `rsi(closes, n=14)`: Wilder
  - `atr(candles, n=14)`: Wilder on true range
  - `adx(candles, n=14)`: Wilder
  - `bollinger(closes, n=20, k=2) -> {mid, upper, lower}`: population std
  - `swings(candles, left=2, right=2) -> {highs:{i,price}[], lows:{i,price}[]}`
  - `levels(candles, tolerance) -> number[]`: cluster swing prices within `tolerance`, return cluster means sorted ascending
  - `percentileRank(xs, x) -> number 0..1`: share of finite `xs` ≤ x

- [ ] **Step 1: Write the failing tests** with hand-checkable values:
  - `sma([1,2,3,4],2)` → `[NaN,1.5,2.5,3.5]`
  - `ema([1,2,3,4,5],3)` → `[NaN,NaN,2,3,4]`
  - `rsi` of 15 strictly rising closes → last value `100`
  - `atr` of bars with constant range 2 and no gaps → last value `2`
  - `bollinger([2,2,2,…×20])` → upper = lower = mid = 2
  - `swings` on a V-shaped series finds one low at the vertex index
  - `levels` with swing prices 100, 100.2, 110 (tolerance 0.5) → `[100.1, 110]`
  - `percentileRank([1,2,3,4],3)` → `0.75`
  - `adx` on a strictly trending synthetic `up` segment (seed 3, 5 days, resampled 60) → last value `> 20`
- [ ] **Step 2: Run** `node --test gold/tests/indicators.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `indicators.js`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: indicators"`.

---

### Task 4: Factors and regime detector (c-5)

**Files:**
- Create: `gold/engine/factors.js`, `gold/engine/regime.js`
- Test: `gold/tests/regime.test.mjs`

**Interfaces:**
- Consumes: Task 1 `buildBars`, `sessionOf`; Task 3 indicators.
- Produces:
  - `computeFactors(bars:Bars, cfg) -> Factors | null` (null when any timeframe is shorter than its need: m5 ≥ 30, m15 ≥ 60, h1 ≥ 210, h4 ≥ 60). `Factors`:

    ```text
    { t, price, atr5, atr15, atr1h, atr4h, atrPct1h /*percentileRank of atr1h within its last 100 values*/,
      ema20_15, ema50_15, rsi5, rsi15, adx4h,
      trend4h /* +1 if ema20>ema50 && close>ema20 on 4H, -1 mirror, else 0 */,
      trend1h /* same rule with ema50/ema200 on 1H */,
      levels /* levels(h1 last 300, tolerance = 0.5*atr1h) */,
      nearestBelow, nearestAbove /* {price, distAtr15} | null */,
      session, bbUpper15, bbLower15, bbMid15, high20_15, low20_15 /* prior 20 closed 15m bars, excluding current */,
      sessionHigh, sessionLow /* of the previous session's m5 bars */ }
    ```

  - `detectRegime(f:Factors, cfg) -> Regime` with rules:
    - `atrPct1h ≥ cfg.regime.highVolPct` → `highvol`
    - else `adx4h ≥ cfg.regime.adxTrend && trend4h === 1` → `bull`
    - else `adx4h ≥ cfg.regime.adxTrend && trend4h === -1` → `bear`
    - else `range`

- [ ] **Step 1: Write the failing tests.** Build bars from `synthetic` (seed 11, start `2026-09-07T00:00:00Z`) and take `buildBars(m5, lastBar.t + 3e5)`:
  - 30 days `up` → `bull`
  - 30 days `down` → `bear`
  - 30 days `range` → `range`
  - 28 days `range` then 2 days `volatile` → `highvol`
  - `computeFactors` on 3 days only → `null`
  - on 30 days every numeric factor is finite
- [ ] **Step 2: Run** `node --test gold/tests/regime.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** both modules.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: factors and regime detector"`.

---

### Task 5: Analysts (votes) and aggregation (b-2)

**Files:**
- Create: `gold/engine/analysts.js`, `gold/engine/aggregate.js`
- Test: `gold/tests/analysts.test.mjs`

**Interfaces:**
- Consumes: `Factors` (Task 4), `CalEvent[]`, `MemEntry[]` (shape only; Task 10 builds memory).
- Produces (each returns a `Vote` with `source:'rules'`):
  - `trendAnalyst(f)`: `score = 0.5*trend4h + 0.3*trend1h + 0.2*sign(ema20_15 - ema50_15)`, `confidence = min(1, adx4h/40)`
  - `momentumAnalyst(f)`: `score = clamp((rsi15-50)/25, -1, 1)`, `confidence = 0.5`
  - `structureAnalyst(f)`: `+0.5` if `nearestBelow.distAtr15 ≤ 0.5`; `-0.5` if `nearestAbove.distAtr15 ≤ 0.5`; both → 0; `confidence 0.6`
  - `newsStandIn(calendar, now, cfg)`: score 0. Confidence 0 unless a high-impact USD event is within ±`newsBlackoutMin`; then confidence 1 and the reason names the event, e.g. `'ข่าว CPI อีก 25 นาที'`. Agent name `news`.
  - `chartStandIn(bars)`: reads the last 4 swings on H1. Higher-high + higher-low → +0.6; lower-high + lower-low → −0.6; else 0; confidence 0.5. Agent `chart`.
  - `kbAnalyst(similar:MemEntry[])`: `score = clamp(meanR/2,-1,1)` over entries with numeric `r`, `confidence = min(1, n/10)`, 0/0 when none. Agent `kb`.
  - `aggregate(votes, weights:{[agent]:number}) -> {score, confidence, breakdown:{agent, w, contribution}[]}`
    - `score = Σ w·c·s / Σ w·c` (0 when the denominator is 0)
    - `confidence = Σ w·c / Σ w`
    - missing weight = 1

- [ ] **Step 1: Write the failing tests:**
  - every analyst returns score in [−1,1] and confidence in [0,1]
  - `trendAnalyst` > 0 on the 30-day `up` factors and < 0 on `down`
  - `newsStandIn` with a high-impact USD event 20 min ahead → confidence 1 and the reason contains the title; 3 h ahead → confidence 0
  - `aggregate([{agent:'a',score:1,confidence:1},{agent:'b',score:-1,confidence:1}],{a:3,b:1}).score === 0.5`
  - all-zero confidence → score 0
- [ ] **Step 2: Run** `node --test gold/tests/analysts.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: analysts and aggregation"`.

---

### Task 6: Setup detectors (Alpha candidates)

**Files:**
- Create: `gold/engine/setups.js`
- Test: `gold/tests/setups.test.mjs`

**Interfaces:**
- Consumes: `Bars`, `Factors`, `cfg.setupParams`.
- Produces:
  - `SETUPS = ['trendPullback','breakout','rangeFade','sessionBreakout']`
  - `detectCandidates(bars, f, cfg) -> Candidate[]` (at most one per setup)
- Detector intent (exact trigger rules are the builder's call per spec §9; risk = |entry − sl|, tp1/tp2 = entry ± tp1R/tp2R × risk):
  - **trendPullback (`market`):** the 15m trend agrees with `trend1h`, the 5m pulled back to ema20_15 ± 0.3·atr15 and the last 5m bar closed back in trend direction. SL = entry ∓ slAtr·atr15.
  - **breakout (`stop`):** the 15m close is within 0.3·atr15 of `high20_15`/`low20_15`. Entry = that level ± 0.1·atr15; SL = slAtr·atr15 beyond.
  - **rangeFade (`limit`):** price touched `bbUpper15`/`bbLower15`. Entry at the band; SL = slAtr·atr15 outside; tp1 not beyond `bbMid15` unless RR allows.
  - **sessionBreakout (`stop`):** within the first 60 min of london or ny, break of the previous session's high/low.
  - `strength` ∈ [0,1] from the detector's own quality (builder's call). `reason` is Thai.

- [ ] **Step 1: Write the failing tests:**
  - for every candidate produced while stepping a 60-day mixed synthetic series (seed 21; segments up 15, range 15, down 15, volatile 5, range 10) every 12th bar after warmup:
    - buy → `sl < entry < tp1 < tp2`; sell mirrored
    - `strength ∈ [0,1]`
    - `entryType` matches the table above
    - `setup ∈ SETUPS`
  - each of the four setups fires at least once over the series
  - `detectCandidates` with `f === null` returns `[]`
- [ ] **Step 2: Run** `node --test gold/tests/setups.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS. If a setup never fires, loosen that detector's threshold; never weaken the test.
- [ ] **Step 5: Commit** `git commit -m "gold: setup detectors"`.

---

### Task 7: Debate stand-in (b-3) and frame builder

**Files:**
- Create: `gold/engine/debate.js`, `gold/engine/frame.js`
- Test: `gold/tests/frame.test.mjs`

**Interfaces:**
- Produces:
  - `debateStandIn(votes:Vote[]) -> Debate`
    - `longCase` = reasons of votes with score > 0.1; `shortCase` = reasons of votes with score < −0.1
    - `net = Σ score·confidence`
    - verdict: `net > 0.15` → `long`; `< −0.15` → `short`; else `no-trade`
  - `buildFrame({regime:Regime, debate:Debate, votes:{news,chart}, calendar, now, cfg, source}) -> Frame`, rules:

    | regime | base side | allowedSetups | riskMult |
    |---|---|---|---|
    | bull | buy | trendPullback, breakout, sessionBreakout | 1 |
    | bear | sell | trendPullback, breakout, sessionBreakout | 1 |
    | range | both | rangeFade, sessionBreakout | 1 |
    | highvol | both | trendPullback | 0.5 |

    The debate then narrows the side:
    - `no-trade` → `none` (veto)
    - `long` + base buy/both → `buy`
    - `short` + base sell/both → `sell`
    - debate against the base (long in bear, short in bull) → `none`

    Other fields:
    - `blackouts`: every high-impact USD event in the next 24 h → `{from: t − 30min, to: t + 30min, title}`
    - `expiresAt = now + 2*cfg.slowEveryMin*60000`
    - `notes` (Thai), e.g. `'ดีเบตสรุป: ไม่เทรด'`

- [ ] **Step 1: Write the failing tests:** one assertion per row of the table and per debate rule (regime + debate → `allowedSide`, `riskMult`, `allowedSetups`); a blackout window from a CPI event; `expiresAt`; `debateStandIn` thresholds at net 0.16 / 0.10 / −0.16.
- [ ] **Step 2: Run** `node --test gold/tests/frame.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: debate stand-in and frame"`.

---

### Task 8: Position sizing and brake state

**Files:**
- Create: `gold/engine/sizing.js`, `gold/engine/brake.js`
- Test: `gold/tests/brake.test.mjs`

**Interfaces:**
- Consumes: `dayStart` (Task 1).
- Produces:
  - `positionSize({equity, riskPct, riskMult, entry, sl, contractSize, minLot, lotStep}) -> {lots, riskAmount}`
    - `lots = floor(equity·riskPct/100·riskMult / (|entry−sl|·contractSize) / lotStep)·lotStep`, rounded to 2 dp
    - `lots < minLot` → `lots = 0`
    - `riskAmount = lots·|entry−sl|·contractSize`
  - `brakeState(trades:Trade[], now, equity, cfg) -> BrakeState`
    - Trades count for today if `at ≥ dayStart(now)`. `unlogged` counts as 1 trade.
    - `openCount` = trades with `pnl === null`, excluding `unlogged`.
    - `pnlToday` = Σ pnl of trades with `exitAt ≥ dayStart`, plus `unlogged` pnl (their `exitAt` equals `at`).
    - `lossTodayPct = max(0, −pnlToday)/equity·100`.
    - `lossStreak` = consecutive losing closed trades today, newest first.
    - `pausedUntil = max(lastLossAt + cooldownAfterLossMin, lossStreak ≥ 2 ? lastLossAt + lossStreakPauseMin : 0)`. It is `null` when no loss today or when already passed.
    - Locks (both last until the next `dayStart`, `lockedUntil` = that time):
      - `lossTodayPct ≥ dailyLossLockPct` → `locked`, `lockReason 'dailyLoss'`
      - else `tradesToday ≥ maxTradesPerDay` → `locked`, `'maxTrades'`

- [ ] **Step 1: Write the failing tests:**
  - `positionSize({equity:1000,riskPct:1,riskMult:1,entry:2000,sl:1995,contractSize:100,minLot:0.01,lotStep:0.01}).lots === 0.02`
  - same with `sl:1950` → `lots 0`
  - `riskMult 0.5` with SL 2.5 away → `0.04` → `0.02`
  - 3 trades today (one `off-plan`, one `unlogged`) → `locked`, `'maxTrades'`
  - a loss of −$20 on 1000 → `lossTodayPct 2` → `locked`, `'dailyLoss'`, `lockedUntil` = next 05:00 BKK
  - a loss closed at 04:59 BKK is not in today's `pnlToday` when `now` = 05:01 BKK
  - a single loss 10 min ago → `pausedUntil` = exitAt + 30 min
  - two consecutive losses → `pausedUntil` = last exitAt + 120 min
  - an open trade → `openCount 1`
- [ ] **Step 2: Run** `node --test gold/tests/brake.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: position sizing and brake state"`.

---

### Task 9: GateKeeper (b-5)

**Files:**
- Create: `gold/engine/gate.js`
- Test: `gold/tests/gate.test.mjs`

**Interfaces:**
- Consumes: `Candidate` + `{lots}` (Task 8), `BrakeState`, `Frame`, `Factors`.
- Produces:
  - `gate({cand, lots, brake, frame, f, now, cfg}) -> GateResult`
  - `checkManual({side, brake, frame, f, now, cfg}) -> GateResult`: the "อยากเข้าไม้" check (spec 6.5) for a trade the user proposes without a plan. It runs only `locked`, `paused`, `maxOpen`, `frameSide`, `frameFresh`, `against4h` and `news`. Plan 3 shows it with `explainGate` and the 60-second countdown, and the trade is always logged as `off-plan`.
- Rules, in order (all are evaluated; `approved` = every `ok`). Thai `detail` text:

  | rule | ok when |
  |---|---|
  | `locked` | `!brake.locked` |
  | `paused` | `!brake.pausedUntil` or `now ≥ brake.pausedUntil` |
  | `maxOpen` | `brake.openCount < cfg.brake.maxOpen` |
  | `frameSide` | `frame.allowedSide` is `both` or equals `cand.side`, and is not `none` |
  | `frameSetup` | `frame.allowedSetups` includes `cand.setup` |
  | `frameFresh` | `now < frame.expiresAt` |
  | `against4h` | `cfg.brake.allowAgainst4h` or not (`buy` && trend4h −1) and not (`sell` && trend4h +1) |
  | `news` | `now` outside every `frame.blackouts` window |
  | `rr` | `|tp1−entry| / |entry−sl| ≥ cfg.gate.minRR` |
  | `slAtr` | `|entry−sl|/f.atr15` in `[slAtrMin, slAtrMax]` |
  | `minLot` | `lots ≥ cfg.minLot` |

- [ ] **Step 1: Write the failing tests:**
  - a baseline approved case, then one test per rule flipping only that input and asserting `approved false` plus that rule's `ok false`
  - `lots 0` → `minLot` fails (Review Focus 3)
  - `frame.allowedSide 'none'` fails `frameSide`
  - `checkManual` with the baseline brake/frame → approved, and its `checks` contain exactly those 7 rules; during a news blackout → `news` fails
- [ ] **Step 2: Run** `node --test gold/tests/gate.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: gatekeeper"`.

---

### Task 10: Memory (c-1), human collaboration (a-5), reflection stand-in (c-2)

**Files:**
- Create: `gold/engine/memory.js`, `gold/engine/human.js`, `gold/engine/reflect.js`
- Test: `gold/tests/memory.test.mjs`

**Interfaces:**
- Produces:
  - `remember(mem:MemEntry[], entry:MemEntry, cfg) -> MemEntry[]`: new array, newest last, capped at `cfg.memoryCap` by dropping the oldest.
  - `recallSimilar(mem, situation, k=5) -> MemEntry[]`
    - similarity = 2·[regime] + 2·[setup] + 1·[side] + 1·[session]
    - keep entries with similarity ≥ 2
    - sort by similarity, then newest first
  - `explainPlan(plan, gate, votes, frame, cfg) -> string[]`: Thai lines covering grade, regime, debate verdict, the top 3 votes by |contribution|, every failed gate rule, and prices with `brokerOffset` applied
  - `explainGate(gate) -> string[]`: Thai lines, one per failed rule
  - `applyFeedback(mem, {planId, action:'accept'|'skip'|'want', reason, at, situation}, cfg) -> MemEntry[]`: kind `feedback`, `text` = action + reason
  - `reflectDay({trades, paper:{plan, outcome}[], from, to}) -> {onPlan:{n,pnl}, offPlan:{n,pnl}, unlogged:{n,pnl}, paperA:{n,sumR}, lessons:string[], source:'rules'}`
- Lesson templates (exact Thai copy):
  - `` `ไม้นอกแผน ${n} ไม้ รวม ${fmt(pnl)}` `` when `offPlan.n > 0`
  - `'ไม้ตามแผนทำได้ดีกว่าไม้นอกแผน'` when `onPlan.pnl > offPlan.pnl` and `offPlan.n > 0`
  - `` `มีไม้ที่ไม่ได้บันทึก ${fmt(pnl)}` `` when `unlogged.n > 0`
  - `` `สัญญาณเกรด A วันนี้ ${n} ครั้ง รวม ${sumR.toFixed(1)}R` ``
  - `fmt` = signed `$` with 2 dp, e.g. `−$35.50`

- [ ] **Step 1: Write the failing tests:**
  - cap drops the oldest
  - `recallSimilar` ranking and threshold
  - `explainPlan` mentions the grade and each failed gate rule
  - `applyFeedback` appends kind `feedback`
  - `reflectDay` with 1 on-plan +$12, 2 off-plan −$30, 1 unlogged −$35.5 → counts and pnl, plus all three lesson strings exactly
- [ ] **Step 2: Run** `node --test gold/tests/memory.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --test gold/tests/memory.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: memory, human collaboration, reflection"`.

---

### Task 11: Selection & grade (b-4), planner (a-4), slow cycle

**Files:**
- Create: `gold/engine/select.js`, `gold/engine/planner.js`, `gold/engine/cycle.js` (slow part)
- Test: `gold/tests/slow.test.mjs`

**Interfaces:**
- Produces:
  - `scoreCandidate(cand, agg) -> number`: `0.5·strength + 0.5·max(0, dir·agg.score)`, where `dir = +1 buy / −1 sell`, clamped to [0,1]
  - `selectTop(cands, agg, k) -> {cand, score}[]`: descending score, stable
  - `gradeOf(score, gateApproved, frameAligned, cfg) -> 'A'|'B'|'C'`
    - `!gateApproved` → C
    - `score ≥ cfg.grade.a && frameAligned` → A (`frameAligned` = the frame names this exact side, not just `both`)
    - `score ≥ cfg.grade.b` → B
    - else C
  - `planSteps(kind:'fast'|'slow'|'nightly', {now, brake, calendar, cfg}) -> string[]` (part ids)
    - market closed and kind ≠ nightly → `[]`
    - fast + `brake.locked` → `['a4','in.ohlcv','in.quant','out.factors','out.risk']`
    - fast normal → every fast part
    - slow → includes `in.text` only if a high/medium-impact USD event lies in `[now−60m, now+240m]`, and skips `b3` when `brake.locked && brake.lockReason === 'dailyLoss'`
    - nightly → `['a4','c1','c2','c3','c4','a2','in.backtest','out.risk']`
  - `slowDue(lastSlowAt, now, calendar, cfg) -> boolean`. True when any of:
    - `now − lastSlowAt ≥ slowEveryMin`
    - a high-impact event starts within the next 35 min and `lastSlowAt < eventT − 35min`
    - an event started 5–35 min ago and `lastSlowAt < eventT + 5min`
  - `runSlowCycle({m5, now, calendar, memory, trades, equity, cfg, ai?:{news?:Vote, chart?:Vote, debate?:Debate}, parts?:Set}) -> {status:'ok'|'insufficient-data'|'closed', frame, regime, trace}`
    - steps: `planSteps('slow')`, then `buildBars`, `computeFactors`, `detectRegime`
    - analyst votes: trend, momentum, structure, plus `ai.news ?? newsStandIn`, `ai.chart ?? chartStandIn`, `kbAnalyst(recallSimilar(...))`, all written without `??` per the Global Constraints
    - debate (`ai.debate` or `debateStandIn`), then `buildFrame` with `source = 'ai'` iff any ai output was used
    - logs: `a4 in.ohlcv in.quant c5 in.text in.chart in.kb c1 b3 a3`

- [ ] **Step 1: Write the failing tests:**
  - `gradeOf` table (A, B and C cases, and C when the gate fails)
  - `selectTop` order
  - `planSteps` for closed / locked / news-window / nightly
  - `slowDue` three cases
  - `runSlowCycle` on 30-day `up` synthetic → `frame.allowedSide === 'buy'`, `regime === 'bull'`, `frame.source === 'rules'`, trace covers `a3 b3 c5`
  - passing `ai:{debate:{verdict:'no-trade',…,source:'ai'}}` → `allowedSide 'none'`, `source 'ai'`
  - 3 days of data → `status 'insufficient-data'`
- [ ] **Step 2: Run** `node --test gold/tests/slow.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.** (`recallSimilar` comes from Task 10.)
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: selection, planner, slow cycle"`.

---

### Task 12: Fast cycle (a-1 Alpha → Portfolio → Trader, a-3 hierarchy, outputs)

**Files:**
- Modify: `gold/engine/cycle.js` (add `runFastCycle`)
- Test: `gold/tests/fast.test.mjs`

**Interfaces:**
- Consumes: Tasks 1–11.
- Produces: `runFastCycle({m5, now, frame, trades, equity, cfg, memory, weights, setupHealth, calendar, parts?}) -> FastResult`

  ```text
  FastResult {
    status: 'ok'|'insufficient-data'|'closed'|'locked'|'no-setup',
    factors, brake, votes, agg, candidates, plan: Plan|null, gate: GateResult|null,
    messages /*bus*/, memoryEntries: MemEntry[], trace
  }
  ```

- Order:
  1. `planSteps('fast')` (a4)
  2. `buildBars` (in.ohlcv)
  3. `computeFactors` (in.quant, out.factors)
  4. `brakeState` (out.risk); if locked → return `'locked'`
  5. votes: trend, momentum, structure, `frame.votes.news`, `frame.votes.chart`, kb (in.text, in.chart, in.kb, c1)
  6. if `f.atrPct1h ≥ cfg.regime.highVolPct` → risk posts to alpha `'ATR สูงผิดปกติ'` (b1), and alpha then drops `market` entries
  7. `aggregate` (b2)
  8. `detectCandidates` filtered to `frame.allowedSetups`, excluding setups paused by `setupHealth` (a3)
  9. `selectTop` k = `cfg.kTop` (b4)
  10. `positionSize` with `frame.riskMult` (out.weights)
  11. build the Plan: `validUntil = now + validBars15m·15min`, `id = 'p' + now` (a1, out.orders)
  12. `gate` (b5) and `gradeOf` (out.signals), using `frameAligned` = `frame.allowedSide === plan.side`
  13. `explainPlan` (a5, from Task 10)
  14. a memory entry of kind `signal` (c1)

  Return `'no-setup'` with `plan null` when no candidate.
- Display prices: every price on the Plan is `+ cfg.brokerOffset` only in `explainPlan` text. Engine numbers stay in data-feed prices.

- [ ] **Step 1: Write the failing tests:**
  - fewer than `warmupBars5m` bars → `status 'insufficient-data'`, and `JSON.stringify(result)` contains no `NaN`/`null` factors (Review Focus 2)
  - locked brake → `'locked'` and `plan null`
  - stepping a 40-day `up` synthetic every 12 bars with a rules frame from `runSlowCycle` yields at least one plan, and every plan has `lots > 0` or `grade 'C'` with a `minLot` failure
  - any plan with `grade 'A'` has `gate.approved === true` and `side === 'buy'`
  - with `frame.allowedSide 'none'` no plan is ever graded above C
  - over a day of steps (slow every 12 bars, fast every bar) `coverage` is > 0 for every fast/slow part: `in.text in.ohlcv in.chart in.kb in.quant a1 a3 a4 a5 b1 b2 b3 b4 b5 c1 c5 out.*`. Use a `volatile` tail so b1 fires.
- [ ] **Step 2: Run** `node --test gold/tests/fast.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: fast cycle"`.

---

### Task 13: Outcome tracking and day-end reconciliation

**Files:**
- Create: `gold/engine/outcome.js`, `gold/engine/reconcile.js`
- Test: `gold/tests/outcome.test.mjs`

**Interfaces:**
- Produces:
  - `trackOutcome(plan:Plan, m5After:Candle[] /*bars with t ≥ plan.createdAt*/, cfg) -> Outcome`
  - `pnlOf({side, lots, fillPrice, exitPrice}, cfg) -> number`: `(exit−fill)·dir·lots·contractSize − commissionPerLot·lots`
  - `reconcileDay({prevBalance, balance, loggedPnl, now, cfg}) -> {diff, unlogged: Trade|null}`
    - `diff = balance − prevBalance − loggedPnl`
    - `|diff| > cfg.reconcileTolerance` → an `unlogged` Trade `{kind:'unlogged', pnl: diff, at: now, exitAt: now, lots: 0, side: null, …}`

Fill and exit rules (candles are bid; `s = spread`, `g = slippage`):

| entry | buy fills when → price | sell fills when → price |
|---|---|---|
| market | first bar → `o + s + g` | first bar → `o − g` |
| limit | `l ≤ entry − s` → `entry` | `h ≥ entry` → `entry` |
| stop | `h ≥ entry − s` → `max(entry, o + s) + g` | `l ≤ entry` → `min(entry, o) − g` |

- Unfilled by `validUntil` → `expired`.
- On the fill bar check SL only. From the next bar check both, with SL first if both are hit.

| exit | buy (bid) | sell (ask = bid + s) |
|---|---|---|
| SL | `l ≤ sl` → `min(sl, o) − g` | `h + s ≥ sl` → `max(sl, o + s) + g` |
| TP1 | `h ≥ tp1` → `tp1` | `l + s ≤ tp1` → `tp1` |

- `r = dir·(exit − fill)/|fill − sl|`.
- `tp2Reached` is informational: whether `tp2` was touched before SL on bars after the TP1 exit.

- [ ] **Step 1: Write the failing tests** (hand-built bars, `spread 0.3`, `slippage 0.1`):
  - buy market TP hit → `status 'tp'`
  - buy SL hit → `'sl'` with `r ≈ −1` within slippage
  - SL and TP in the same bar → `'sl'`
  - sell mirror
  - buy limit never touched before `validUntil` → `'expired'`
  - **gap through SL across a weekend** (Fri bar, then Sun 22:00 bar opening below SL) → exit at `open − g`, `r < −1` (Review Focus 1)
  - `pnlOf` 0.02 lot, +5 move → `10`
  - `reconcileDay({prevBalance:1000, balance:964.5, loggedPnl:0, …})` → `diff −35.5` and an `unlogged` trade; diff 0.6 → `null`
- [ ] **Step 2: Run** `node --test gold/tests/outcome.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: outcome tracking and reconciliation"`.

---

### Task 14: Reward (c-3) and performance (c-4)

**Files:**
- Create: `gold/engine/reward.js`, `gold/engine/performance.js`
- Test: `gold/tests/adapt.test.mjs`

**Interfaces:**
- Produces:
  - `updateWeights(weights, records:{votes:Vote[], r:number}[], cfg) -> weights` (new object). For each vote: `w ← clamp(w·exp(lr·sign(r)·score·confidence), min, max)`; missing weight starts at 1; `r === 0` → no change.
  - `metrics(rs:number[]) -> {n, winRate, expectancy, sumR, sharpe, maxDrawdownR, profitFactor}`
    - `sharpe = mean/sampleStd` (per trade, not annualised; 0 when n < 2 or std 0)
    - `profitFactor = Σwins/|Σlosses|` (`Infinity` when there are no losses, 0 when there are no wins)
    - `maxDrawdownR` = largest peak-to-trough of cumulative R
  - `pearson(xs, ys) -> number` (0 when either side has zero variance)
  - `setupHealth(records:{setup, r, at}[], cfg) -> {[setup]:'active'|'paused'}`: paused when the setup's last `perf.window` trades number ≥ `perf.minN` and have expectancy < `perf.pauseExpectancyR`

- [ ] **Step 1: Write the failing tests:**
  - `metrics([1,-1,2,-1])` → `winRate 0.5`, `expectancy 0.25`, `sumR 1`, `maxDrawdownR 1`, `profitFactor 1.5`, `sharpe ≈ 0.1667`
  - `pearson([1,2,3],[2,4,6]) === 1`
  - `updateWeights` up/down/clamp/zero-r cases
  - `setupHealth`: 12 trades at −0.5R → paused; 5 trades at −1R → active (n < minN)
- [ ] **Step 2: Run** `node --test gold/tests/adapt.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: reward and performance"`.

---

### Task 15: Backtester, part toggles, ablation

**Files:**
- Create: `gold/engine/backtest.js`
- Test: `gold/tests/backtest.test.mjs`

**Interfaces:**
- Consumes: `runSlowCycle`, `runFastCycle`, `trackOutcome`, `brakeState`, `updateWeights`, `setupHealth`, `metrics`, `remember`, `reflectDay`.
- Produces:
  - `MINIMAL_PARTS = ['in.ohlcv','in.quant','a1','b5','out.factors','out.signals','out.weights','out.orders','out.risk']`
  - `runBacktest({m5, cfg, parts?:Set<string> /*default all PARTS*/, startEquity?, calendar?}) -> {trades, metrics, equityCurve:{t,equity}[], coverage, gradeCounts:{A,B,C}, paper:{plan,outcome}[], weights, assumptions:string[]}`
  - `runAblation({m5, cfg, extraParts?:string[]}) -> {full, minimal, perPart:{[part]:{metrics}}}`: `perPart` only for the ids in `extraParts`, each = full minus that part

Simulation rules:
- Walk closed 5m bars from index `cfg.warmupBars5m`.
- Each cycle sees only the last `cfg.lookback` bars per timeframe, ending at the current bar. **No future bar is ever passed in.**
- Run the slow cycle when `slowDue`, the fast cycle every bar.
- The simulated user takes every **A** plan that passes the gate, filling and exiting via `trackOutcome` over later bars. The resulting Trade (`kind 'on-plan'`) feeds `brakeState`. A and B plans are paper-tracked.
- At each `dayStart` boundary run the nightly-lite step: `updateWeights` from resolved paper records, then `setupHealth`, then `reflectDay` into memory.
- `assumptions` must include these exact lines:
  - `'ส่วนที่ใช้ AI ถูกแทนด้วยกฎใน backtest'`
  - `'ผู้ใช้เข้าทุกสัญญาณเกรด A ที่ผ่าน Gate'`
  - `` `ต้นทุน: spread ${s}, slippage ${g}, ค่าคอม ${c}/lot` ``

`NEUTRAL` behaviour when a part is disabled (exported constant documenting this table):

| part off | behaviour |
|---|---|
| in.text | news vote confidence 0, no blackouts |
| in.chart | chart vote confidence 0 |
| in.kb / c1 | kb vote confidence 0, memory not written |
| a3 | frame ignored for side/setups (side `both`, all setups) |
| a4 | every step runs, no skipping |
| a5 | no explanation |
| b1 | no messages (alpha keeps market entries) |
| b2 | votes reduced to trend only |
| b3 | debate verdict follows regime base side |
| b4 | first candidate taken, score = strength |
| b5 | gate approves all except `minLot` |
| c2 | no reflection |
| c3 | weights fixed at 1 |
| c4 | every setup active |
| c5 | regime fixed `range`, riskMult 1, all setups |
| a2 / in.backtest | no tuning (tuning is nightly in production only) |

- [ ] **Step 1: Write the failing tests:**
  - **No-lookahead:** run on series S and on S′ = S with every bar after index k replaced by random bars. Trades opened before bar k must be identical in both runs (same ids, fills and exits when their exits are also before k).
  - Determinism: the same input gives the same output.
  - `metrics.n === trades.length`, and the equity curve ends at `start + Σpnl`.
  - With `brake.maxTradesPerDay 1` no trading day has more than 1 trade.
  - `coverage` is > 0 for every part in `MINIMAL_PARTS` on a minimal run.
  - `runAblation` returns `full` and `minimal` with numeric metrics.
  - Every string in `assumptions` is present.
  - Performance: 60 days of synthetic bars finish in < 30 s (`node --test` timeout).
- [ ] **Step 2: Run** `node --test gold/tests/backtest.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.** Resample the whole series once and index by time with a binary search to keep cost linear-ish.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: backtester and ablation"`.

---

### Task 16: Iterative tuning (a-2)

**Files:**
- Create: `gold/engine/tune.js`
- Test: `gold/tests/tune.test.mjs`

**Interfaces:**
- Consumes: `runBacktest` (Task 15), `metrics`.
- Produces: `tuneSetup({m5, setup, grid:object[] /*≤12 param sets*/, cfg, trace?}) -> {chosen, current, trainBest, testExpectancy:{current, chosen}, accepted, iterations}`
  - Split by time: first 70 % train, last 30 % test.
  - Pick the grid entry with the best train expectancy for trades of that `setup`. Accept it only if its test expectancy > the current params' test expectancy + 0.05 and its test n ≥ `cfg.perf.minN`. Otherwise keep `current`.
  - `iterations = grid.length`; a grid longer than 12 throws.
  - Logs `a2` and `in.backtest` to `trace` when given.

- [ ] **Step 1: Write the failing tests:**
  - a grid of only the current params → `accepted false`, `chosen` deep-equals current
  - a grid of 13 throws
  - `iterations` equals the grid length
  - the trace has `a2`
  - the result is deterministic
- [ ] **Step 2: Run** `node --test gold/tests/tune.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: iterative tuning"`.

---

### Task 17: Nightly pass, full 26-part coverage, CSV + CLI, README

**Files:**
- Create: `gold/engine/nightly.js`, `gold/engine/csv.js`, `gold/tools/backtest-cli.mjs`, `gold/README.md`
- Test: `gold/tests/nightly.test.mjs`

**Interfaces:**
- Produces:
  - `runNightly({m5, now, trades, paper:{plan,outcome}[], memory, weights, cfg, ai?:{reflection?:{lessons:string[]}}, tuneGrids?:{[setup]:object[]}}) -> {paper /*outcomes re-tracked*/, weights, setupHealth, reflection, memory, tuned:{[setup]:result}, trace}`
    - steps in order: re-track open paper outcomes (`trackOutcome`), `updateWeights` (c3), `setupHealth` + `metrics` (c4), `reflectDay` (c2; `ai.reflection.lessons` replaces lessons when given), lessons and outcomes into memory (c1), `tuneSetup` for each grid (a2, in.backtest), `out.risk` summary
  - `parseCandlesCsv(text) -> Candle[]`: header `time,open,high,low,close[,volume]`; `time` ISO or epoch seconds/ms; passes through `normalize`
  - CLI:
    - `node gold/tools/backtest-cli.mjs --synthetic --days 60 --seed 1` or `--csv path/to/xauusd_5m.csv`
    - optional `--ablation`
    - prints: metrics table, grade counts, assumptions, and a 26-row coverage table with `PART_LABELS`. With `--ablation` it also prints the full vs minimal comparison.
    - exits 0
- **Acceptance test (spec 6.13):** one simulated trading day on synthetic data with a volatile tail and a high-impact calendar event inside the day. Run `runSlowCycle` when due, `runFastCycle` every bar, then `runNightly` with a 2-entry tune grid, and merge all traces. `coverage` must be > 0 for **all 26** `PARTS`.
- `gold/README.md` (Thai):
  - what Gold Desk is
  - that this is plan 1 (engine) of 3
  - how to run tests and the CLI
  - the 26-part map with the module per part
  - that backtest results are not a profit guarantee, and that AI parts use rules in backtest

- [ ] **Step 1: Write the failing tests:**
  - the acceptance test above
  - `parseCandlesCsv` with ISO and epoch-second rows, a duplicate row and an unsorted row
  - `runNightly` lowers the weight of an analyst that voted against two losing paper trades
  - spawning the CLI with `--synthetic --days 20 --seed 2` (via `node:child_process` `spawnSync`) exits 0, and stdout contains `'out.risk'` and `'สัญญาณเกรด'`
- [ ] **Step 2: Run** `node --test gold/tests/nightly.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** the modules, the CLI and the README.
- [ ] **Step 4: Run the full suite** `node --test gold/tests/*.test.mjs`, then `node --test tests/*.test.mjs` (Advisor Desk is untouched). Expected: all PASS.
- [ ] **Step 5: Run the CLI once for the record:** `node gold/tools/backtest-cli.mjs --synthetic --days 60 --seed 1 --ablation`. Expected: the tables print, all 26 coverage rows are > 0 in the full run, exit 0.
- [ ] **Step 6: Commit**

```bash
git add gold/engine/nightly.js gold/engine/csv.js gold/tools/backtest-cli.mjs gold/README.md gold/tests/nightly.test.mjs
git commit -m "gold: nightly pass, CSV loader, backtest CLI, README"
```
