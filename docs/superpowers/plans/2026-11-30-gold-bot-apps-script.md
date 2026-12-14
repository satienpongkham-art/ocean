# Gold Bot (Apps Script + Twelve Data + Telegram) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A free, assistant-only gold signal bot that runs on Google's servers every 5 minutes, pulls XAU/USD bars from Twelve Data, applies the GoldDaySetup rules (Setup 1 + Setup 3) and sends the signal to Telegram, with a Google Sheet log and a `backtest()` button.

**Architecture:** Two Apps Script files that share one global scope. `gold-bot/Logic.js` is pure (no Google services): rules ported 1:1 from `mt5/GoldDaySetup/Logic.mqh`, plus bar parsing, EMA, swings, signal scan and trade simulation. `gold-bot/Bot.js` is the thin I/O shell (UrlFetchApp, PropertiesService, SpreadsheetApp, ScriptApp). Node tests load both files into a `node:vm` context exactly as Apps Script would (global functions, no modules), with mocked Google services for `Bot.js`.

**Tech Stack:** Google Apps Script (V8), Twelve Data REST `time_series`, Telegram Bot API `sendMessage`, Node 22 `node:test` + `node:vm` for tests.

**Spec:** `docs/superpowers/specs/2026-11-30-gold-bot-apps-script-design.md` (base rules: `docs/superpowers/specs/2026-11-30-gold-day-setup-ea-design.md` incl. แก้ไขครั้งที่ 1; reference implementation `mt5/GoldDaySetup/Logic.mqh` and `mt5/GoldDaySetup.mq5` lines 270–340 and 430–480)

## Global Constraints

- Plain Apps Script files: top-level `function` declarations and `var` only (no `import`/`export`, no `require`, no top-level `const`/`let` — tests read globals off the vm context). No npm dependencies.
- Never place an order or call any broker. Only outbound hosts: `api.twelvedata.com`, `api.telegram.org`.
- Secrets only in Script Properties: `TWELVE_DATA_KEY`, `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`. No key, token or chat id in any committed file, test fixture or README example (use placeholders like `ใส่คีย์ของคุณ`).
- Time: Twelve Data is called with `timezone=Asia/Bangkok`; bar times are stored as "Thai-local ms" = `Date.UTC(y, m-1, d, H, M)` of the Bangkok wall-clock string. Current Thai-local ms = `Date.now() + 7*3600*1000`. Never use `Date#getHours()`/`getDay()` (Apps Script project timezone must not matter) — only `getUTC*` on Thai-local ms.
- Config object `var GB = {…}` in `Logic.js` with exactly: `SYMBOL:'XAU/USD'`, `SL_POINTS:500`, `TP_POINTS:1000`, `TOUCH_POINTS:100`, `EMA_TREND:50`, `EMA_SLOPE_BARS:3`, `EMA_PULLBACK:20`, `SWING_LOOKBACK:50`, `SWING_COUNT:3`, `START_MIN:840`, `END_MIN:1440`, `FORCE_CLOSE_MIN:240`, `USE_SETUP1:true`, `USE_SETUP3:true`, `SETUP3_TREND_FILTER:true`, `LOT:0.1`, `OZ_PER_LOT:100`, `SPREAD_PRICE:0.30`.
- 1 point = $0.01 price. USD at 0.1 lot = price move × `LOT × OZ_PER_LOT` (= ×10). Risk shown = 500 pts → $50.
- Signals only on closed 15m bars whose **close** Thai time is in [14:00, 24:00) (end-exclusive; the 23:45 bar closing at 24:00 is out), Monday–Friday Thai (by bar open time). One signal per Thai day (`dayKey` of the signal bar open time). Setup 1 wins ties.
- Setup 3 levels order: PDH, PDL, then H4 fractal swings (2 bars each side) newest first, high before low on the same bar, up to 3 per side within the last 50 closed H4 bars; first matching level wins. Setup 3 trend filter uses the H4 direction only.
- HTF trend = `trendDir(close[i], ema50[i], ema50[i-3])` on the last H1/H4 bar **closed at or before the 15m signal bar's close time**. EMA seeded with the SMA of the first `period` values; earlier entries `NaN`.
- Exact Telegram texts (plain text, no `parse_mode`):
  - signal: `GoldBot Setup1 BUY XAU/USD @2001.20 SL 1996.20 TP 2011.20 | เสี่ยง ≈$50 ที่ 0.1 lot` (prices `toFixed(2)`, `SELL` for short)
  - ready: `GoldBot ระบบพร้อม 14/12/2026 · เทรนด์ 4h ขึ้น · 1h ลง · แนว 2650.10 / 2633.40 / …` (direction words `ขึ้น`/`ลง`/`ไม่ชัด`; levels in Setup 3 order, `toFixed(2)`, joined by ` / `; `แนว -` when none)
  - fetch failure (once, on the 3rd consecutive failure): `GoldBot ดึงข้อมูลไม่สำเร็จ 3 รอบติดกัน: <error message>`
  - setup done: `GoldBot ตั้งค่าเสร็จ ✅ จะหาสัญญาณ 14:00–24:00 เวลาไทย (จ.–ศ.) · ระบบนี้ไม่ส่งออเดอร์`
- All user-facing strings (Telegram, Sheet headers, thrown errors, README) in Thai, except the fixed `GoldBot Setup… XAU/USD …` prefix.
- Test command for everything: `node --test gold-bot/tests/*.test.mjs` (run from repo root).

## Review Focus

1. **Twelve Data error with HTTP 200** (`{"status":"error","code":429|403,"message":…}`) or non-JSON body → counted as a fetch failure, never a crash and never a fake signal. Pinned in Task 4 test `api error json counts as failure`.
2. **Running `setup()` twice** → exactly one `tick` trigger remains. Pinned in Task 4 test `setup is idempotent`.
3. **Missing Script Property** → `setup()` throws a Thai message naming the key; `tick()` returns without fetching. Pinned in Task 4 test `missing properties`.
4. **Weekend / outside window** → no Twelve Data call at all (quota). Pinned in Task 4 test `no fetch outside window or on weekend`.
5. **API lags one bar** (newest closed bar not yet published) → the missed bar is evaluated on the next fetch, and no bar or day is ever alerted twice. Pinned in Task 4 test `lagging bar is caught up without duplicates`.

---

### Task 1: Rules port + vm test loader

**Files:**
- Create: `gold-bot/Logic.js`
- Create: `gold-bot/tests/load.mjs`
- Test: `gold-bot/tests/logic.test.mjs`

**Interfaces:**
- Produces (`gold-bot/tests/load.mjs`): `export function loadGas(files: string[], globals?: object): vm.Context` — reads each file (paths relative to `gold-bot/`), runs them in order in one `vm.createContext({...globals})`, returns the context.
- Produces (`Logic.js`, all global): `var GB` (Global Constraints); `pointsToPrice(points) → number`; `trendDir(close, ema, emaPrev) → -1|0|1`; `confirmedTrend(dirH4, dirH1)`; `isBullRejection(o,h,l,c,po,pc) → bool`; `isBearRejection(…)`; `setup1Signal(trend,o,h,l,c,po,pc,ema20,touch) → -1|0|1`; `setup3Signal(level,trendFilterDir,filterOn,o,h,l,c,po,pc,touch)`; `isSwingHigh(h0,h1,h2,h3,h4)`; `isSwingLow(…)`; `inWindow(minute,startMin,endMin)`; `shouldForceClose(thaiMin,closeMin,startMin)`; `pickSignal(s1,s3)`; `computeStops(dir,entry,slPts,tpPts) → {sl,tp}`; `thaiMs(utcMs) → number`; `minuteOfDay(thaiMs) → 0..1439`; `dayKey(thaiMs) → 'YYYY-MM-DD'`; `isWeekday(thaiMs) → bool` (Mon–Fri).

- [ ] **Step 1: Write the failing tests** in `gold-bot/tests/logic.test.mjs` (`const L = loadGas(['Logic.js'])`). Port every assertion of `mt5/tests/test_logic.cpp` except `ThaiMinutes`, `SpreadOk`, `LotIsExact` (not used here), with the same numbers, e.g.:

```js
test('setup1 vectors', () => {
  assert.equal(L.setup1Signal(1,2000.5,2003,2000.2,2002.5,2001.0,2000.6,2000,1.0), 1);
  assert.equal(L.setup1Signal(-1,1999.5,1999.8,1997.0,1997.5,1999.0,1999.4,2000,1.0), -1);
});
test('stops', () => {
  assert.deepEqual(L.computeStops(1,2000,500,1000), {sl:1995, tp:2010});
  assert.deepEqual(L.computeStops(-1,2000,500,1000), {sl:2005, tp:1990});
});
test('thai time helpers', () => {
  const t = L.thaiMs(Date.UTC(2026,11,14,7,0));       // 07:00 UTC Mon = 14:00 Thai
  assert.equal(L.minuteOfDay(t), 840);
  assert.equal(L.dayKey(L.thaiMs(Date.UTC(2026,11,14,17,30))), '2026-12-15'); // 00:30 Thai next day
  assert.equal(L.isWeekday(t), true);
  assert.equal(L.isWeekday(L.thaiMs(Date.UTC(2026,11,19,7,0))), false);      // Saturday
});
test('GB config values', () => { assert.equal(L.GB.SL_POINTS, 500); assert.equal(L.GB.START_MIN, 840); });
```
(Use a `near` helper for float comparisons in `computeStops` if `deepEqual` trips on rounding.)

- [ ] **Step 2: Run and verify it fails** — `node --test gold-bot/tests/*.test.mjs` → FAIL (`Logic.js` missing / functions undefined).

- [ ] **Step 3: Implement** `load.mjs` and the functions above in `Logic.js`, formulas identical to `Logic.mqh` (`Math.abs/min/max`). File header comment in Thai: pure logic, shared by Apps Script and Node, do not call Google services here.

- [ ] **Step 4: Run tests** — same command → all PASS.

- [ ] **Step 5: Commit** — `git add gold-bot && git commit -m "feat(gold-bot): port GoldDaySetup rules to Apps Script JS with node tests"`

---

### Task 2: Bars, indicators, levels and signal scan

**Files:**
- Modify: `gold-bot/Logic.js`
- Test: `gold-bot/tests/signals.test.mjs`
- Create: `gold-bot/tests/fixtures.mjs` (synthetic bar builders, no real API data)

**Interfaces:**
- Consumes: Task 1 globals.
- Produces (all global in `Logic.js`):
  - `parseBars(values) → Bar[]` where `Bar = {t, o, h, l, c}` (numbers; `t` Thai-local ms from `'YYYY-MM-DD HH:MM:SS'` or `'YYYY-MM-DD'`), sorted ascending (Twelve Data returns newest first). Throws `Error('ข้อมูลแท่งไม่ถูกต้อง')` on a missing/NaN field or empty input.
  - `lastClosedIndex(bars, intervalMin, atMs) → int` — last index with `t + intervalMin*60000 <= atMs`, else `-1` (binary search).
  - `ema(values, period) → number[]` (SMA seed, `NaN` before `period-1`).
  - `trendAt(bars, emaArr, i, slopeBars) → -1|0|1` (0 when `i < slopeBars`, `i < 0`, or any `NaN`).
  - `swingLevels(h4, i, lookback, count) → [{price, kind:'H'|'L'}]` — candidates `j` from `i-2` down to `max(2, i-lookback+1)` (fractal needs `j+2 <= i`), newest first, high before low at same `j`, stop each side at `count`.
  - `prevDayHL(d1, dayStartMs) → {h, l} | null` — last daily bar with `t < dayStartMs`.
  - `buildContext({m15, h1, h4, d1}, p = GB) → ctx` with `ctx.ema20`, `ctx.emaH1`, `ctx.emaH4` precomputed.
  - `marketView(ctx, atMs) → {trendH4, trendH1, trend, levels:[{price, label}] | null}` — HTF via `lastClosedIndex(h1,60,atMs)` / `(h4,240,atMs)`; labels `'PDH','PDL','H4H1'…,'H4L1'…`; `levels` null when no previous day or `< 5` closed H4 bars.
  - `signalAt(ctx, k) → Signal | null`, `Signal = {k, t, closeT, day, setup:1|3, dir:1|-1, entry, sl, tp}`; `entry = m15[k].c`; null when `k < 1`, outside window/weekday, `ema20[k]` NaN, or no setup.
  - `scanSignals(ctx, fromK, toK, usedDays) → Signal[]` — ascending, skips days in `usedDays` (plain object `{ 'YYYY-MM-DD': true }`), at most one per day; mutates nothing passed in.
  - `formatSignal(sig, p = GB) → string`, `formatReady(view, thaiNowMs) → string` (exact texts in Global Constraints; date `DD/MM/YYYY` from `thaiNowMs`).

- [ ] **Step 1: Write fixtures** in `fixtures.mjs`: `export function bar(isoThai, o, h, l, c)` returning a Twelve Data-style value object (strings), and `export function series(startIsoThai, intervalMin, n, priceFn)` producing newest-first values for a smooth trend (`priceFn(i)` → close; o/h/l derived ±0.3).

- [ ] **Step 2: Write the failing tests** in `signals.test.mjs`:
  - `parseBars sorts ascending and parses date-only` — 2 newest-first values → `bars[0].t < bars[1].t`; `'2026-12-14'` → `Date.UTC(2026,11,14)`; `{close:'x'}` throws `/ข้อมูลแท่งไม่ถูกต้อง/`.
  - `lastClosedIndex excludes forming bar` — 15m bars at 14:00 and 14:15 Thai, `atMs` = 14:29 → `0`; 14:30 → `1`; 13:59 → `-1`.
  - `ema seed` — `ema([1,2,3,4],3)` → `[NaN,NaN,2,3]`.
  - `swingLevels newest first and lookback` — highs `[1,2,5,3,4,2,1]` closed to `i=6` → first H is `5`; a swing at `j = i-lookback` is excluded.
  - `prevDayHL` returns yesterday, `null` when none.
  - `no lookahead on HTF` — ctx where the H1 bar starting 14:00 is strongly against trend: a 15m bar closing 14:15 must use the H1 bar that closed at 14:00, not the 14:00–15:00 one (`marketView(ctx, 14:15).trendH1` unchanged when that bar is mutated).
  - `setup1 end-to-end` — uptrend fixture (H4/H1 rising, 15m rising) whose last 15m bar (closing 15:00 Thai Monday) is a bull pin bar touching `ema20`: `signalAt` → `{setup:1, dir:1, entry:c, sl:c-5, tp:c+10}`; same bar at close 24:00 (23:45 bar) → `null`; same bar on Saturday → `null`.
  - `one signal per day` — two qualifying bars same day → `scanSignals` returns 1; with `usedDays` containing that day → 0.
  - `formatSignal exact` — `{setup:1,dir:1,entry:2001.2,sl:1996.2,tp:2011.2}` → `'GoldBot Setup1 BUY XAU/USD @2001.20 SL 1996.20 TP 2011.20 | เสี่ยง ≈$50 ที่ 0.1 lot'`.
  - `formatReady exact` — view `{trendH4:1,trendH1:-1,levels:[{price:2650.1},{price:2633.4}]}` at 14 Dec 2026 → `'GoldBot ระบบพร้อม 14/12/2026 · เทรนด์ 4h ขึ้น · 1h ลง · แนว 2650.10 / 2633.40'`; `levels:null` → ends with `แนว -`.

- [ ] **Step 3: Run and verify failures** — `node --test gold-bot/tests/*.test.mjs` → new tests FAIL, Task 1 tests PASS.

- [ ] **Step 4: Implement** the Produces list in `Logic.js`. `signalAt` mirrors `mt5/GoldDaySetup.mq5` 430–480: s1 only if `USE_SETUP1`; s3 loops levels in order only if `USE_SETUP3` and levels non-null, with `setup3Signal(level, trendH4, SETUP3_TREND_FILTER, …)`; `pickSignal`; touch = `pointsToPrice(TOUCH_POINTS)`; prev bar = `m15[k-1]`.

- [ ] **Step 5: Run tests** → all PASS.

- [ ] **Step 6: Commit** — `git commit -am "feat(gold-bot): bar parsing, EMA, levels and signal scan"` (add new test files first).

---

### Task 3: Trade simulation for backtest

**Files:**
- Modify: `gold-bot/Logic.js`
- Test: `gold-bot/tests/backtest.test.mjs`

**Interfaces:**
- Consumes: `Signal`, `Bar`, `ctx`, `scanSignals`, `shouldForceClose`, `minuteOfDay`, `GB`.
- Produces:
  - `simulateTrade(m15, sig, p = GB) → {exitT, exit, result:'TP'|'SL'|'TIME'|'OPEN', usd}` — walk `j = sig.k+1…`; per bar, first: if `shouldForceClose(minuteOfDay(bar.t), FORCE_CLOSE_MIN, START_MIN)` exit at `bar.o` as `'TIME'`; then SL (low/high touches `sl`) before TP in the same bar (conservative); end of data → `'OPEN'`, `usd: 0`. `usd = (exit-entry)*dir*LOT*OZ_PER_LOT - SPREAD_PRICE*LOT*OZ_PER_LOT`, rounded to cents.
  - `summarize(trades) → {count, wins, losses, timeouts, open, winRate, totalUsd, maxLossStreak}` — `count` excludes OPEN; win = `usd > 0`; `winRate` in 0..1 (0 when count 0); `timeouts` = result TIME; `maxLossStreak` = longest run of `usd < 0`.
  - `runBacktest(ctx) → {trades: [{...Signal, ...simulateTrade}], summary}` — `scanSignals(ctx, 1, lastIndex, {})` then simulate each.

- [ ] **Step 1: Write the failing tests**: `TP hit` (buy, a later bar high ≥ tp → `result 'TP'`, `usd` = 10×10 − 3 = `97`); `SL hit` (`usd` = −50 − 3 = `-53`); `both in one bar → SL`; `force close at 04:00` (no hit, bar at 04:00 Thai with open entry+2 → `'TIME'`, `usd` = `17`); `end of data → OPEN`; `sell side symmetric`; `summarize` on `[97,-53,-53,17,OPEN]` → `{count:4,wins:2,losses:2,timeouts:1,open:1,winRate:0.5,totalUsd:8,maxLossStreak:2}`.
- [ ] **Step 2: Run and verify failures.**
- [ ] **Step 3: Implement** the three functions.
- [ ] **Step 4: Run tests** → all PASS.
- [ ] **Step 5: Commit** — `"feat(gold-bot): backtest trade simulation and summary"`.

---

### Task 4: Bot.js (Twelve Data, Telegram, Sheet, trigger) with mocked Google services

**Files:**
- Create: `gold-bot/Bot.js`
- Create: `gold-bot/tests/gas-mock.mjs`
- Test: `gold-bot/tests/bot.test.mjs`

**Interfaces:**
- Consumes: everything in `Logic.js`.
- Produces (`Bot.js`, global):
  - User-runnable: `setup()`, `findChatId()`, `tick()`, `backtest()`.
  - Internal (trailing `_`, hidden in the Apps Script run menu): `runTick_(nowUtcMs)`, `fetchSeries_(interval, outputsize) → Bar[]`, `fetchAll_(sizes) → {m15,h1,h4,d1}`, `sendTelegram_(text)`, `sheet_(name, headerRow) → Sheet`, `props_() → {key, token, chatId}` (throws `Error('ยังไม่ได้ใส่ ' + name + ' ใน Script Properties')` for the first missing one).
  - Twelve Data URL: `https://api.twelvedata.com/time_series?symbol=XAU%2FUSD&interval=<15min|1h|4h|1day>&outputsize=<n>&timezone=Asia%2FBangkok&apikey=<key>` via `UrlFetchApp.fetch(url, {muteHttpExceptions:true})`; throw (Thai message incl. code/message) on HTTP ≠ 200, unparsable JSON, `status === 'error'`, or missing `values`.
  - Sizes: live `{m15:300, h1:300, h4:300, d1:10}`; backtest `{m15:5000, h1:1500, h4:500, d1:100}`.
  - Telegram: `POST https://api.telegram.org/bot<token>/sendMessage`, payload `{chat_id, text}`, `muteHttpExceptions:true`; throw Thai error if response `ok` is false.
  - State in Script Properties: `GB_LAST_FETCH_BAR`, `GB_LAST_EVAL_T`, `GB_SIGNAL_DAY`, `GB_READY_DAY`, `GB_FAIL_COUNT`.
  - Sheets (bound spreadsheet `SpreadsheetApp.getActiveSpreadsheet()`): `signals` header `['เวลาแท่ง (ไทย)','setup','ทิศ','เข้า','SL','TP']`; `status` overwritten as key/value rows (`รันล่าสุด`, `แท่งล่าสุด`, `เทรนด์ 4h`, `เทรนด์ 1h`, `แนว`, `ผิดพลาดติดกัน`, `ข้อผิดพลาดล่าสุด`); `backtest` cleared then summary rows + trade table.

`runTick_(nowUtcMs)` algorithm (decided here; implementer follows it):
```
nowT = thaiMs(nowUtcMs); barT = floor(nowT/900000)*900000 - 900000; closeT = barT + 900000
if !isWeekday(barT) or !inWindow(minuteOfDay(closeT), START_MIN, END_MIN): return
if String(barT) == GB_LAST_FETCH_BAR: return
props_()  (on throw: Logger.log and return — no fetch)
try data = fetchAll_(live sizes) catch e:
    n = FAIL_COUNT+1; save; if n == 3: sendTelegram_(fail text); write status; return
FAIL_COUNT = 0; GB_LAST_FETCH_BAR = barT
ctx = buildContext(data); last = lastClosedIndex(ctx.m15, 15, nowT)
if READY_DAY != dayKey(barT): sendTelegram_(formatReady(marketView(ctx, closeT), nowT)); READY_DAY = dayKey(barT)
from = first k with m15[k].t > GB_LAST_EVAL_T and m15[k].t + 900000 >= nowT - 3600000
for sig in scanSignals(ctx, from, last, {[SIGNAL_DAY]: true}): sendTelegram_(formatSignal(sig)); append signals row; SIGNAL_DAY = sig.day
GB_LAST_EVAL_T = m15[last].t; write status
```
`setup()`: `props_()`; create the three sheets with headers; delete every project trigger whose handler is `tick`, then `ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create()`; `sendTelegram_(setup text)`. `findChatId()`: GET `getUpdates` with token, take `result[last].message.chat.id`, save `TELEGRAM_CHAT_ID`, log a Thai confirmation; throw Thai hint "ส่งข้อความหาบอทก่อน แล้วรันใหม่" if empty. `backtest()`: fetch backtest sizes, `runBacktest(buildContext(data))`, write `backtest` sheet (rows: `จำนวนไม้`, `ชนะ`, `แพ้`, `ปิดตามเวลา`, `ยังเปิดอยู่`, `อัตราชนะ` as %, `กำไรรวม ($ ที่ 0.1 lot)`, `แพ้ติดกันสูงสุด`, `ช่วงข้อมูล`, note `ข้อมูลย้อนหลังไม่รับประกันอนาคต`), then the per-trade table; send no Telegram.

- [ ] **Step 1: Write `gas-mock.mjs`**: `export function makeGas({props = {}, twelve, telegramOk = true})` returning `{globals, calls, sheets, props, triggers}` where `globals` has `UrlFetchApp`, `PropertiesService.getScriptProperties()` (`getProperty/setProperty/setProperties/deleteProperty`), `SpreadsheetApp.getActiveSpreadsheet()` (`getSheetByName/insertSheet`; sheet `appendRow/clear/getRange(r,c,nr,nc).setValues/getLastRow`), `ScriptApp` (`getProjectTriggers/deleteTrigger/newTrigger(...).timeBased().everyMinutes(n).create()`), `Logger.log`. `twelve(params)` returns `{code, body}` for a Twelve Data URL; every call is recorded in `calls` as `{host, params|payload}`.
- [ ] **Step 2: Write the failing tests** in `bot.test.mjs` (load `['Logic.js','Bot.js']` with mock globals; build Twelve Data responses from `fixtures.mjs`), one `test` each:
  - `missing properties` — no props: `setup()` throws `/TWELVE_DATA_KEY/`; `runTick_(Mon 15:01 Thai)` makes zero Twelve Data calls.
  - `setup is idempotent` — run twice → 1 trigger, handler `tick`, 5 minutes; three sheets exist; one Telegram call with the setup text.
  - `no fetch outside window or on weekend` — Mon 13:50, Mon 00:05, Sat 15:01 Thai → zero Twelve Data calls.
  - `fetches 4 series once per bar` — Mon 15:01 then 15:06 → 4 calls then none more; URL params `symbol=XAU/USD`, `timezone=Asia/Bangkok`, intervals `15min,1h,4h,1day`.
  - `ready message once per day` — first tick of the day sends text starting `GoldBot ระบบพร้อม`; next bar's tick does not.
  - `signal sent once, logged, and not repeated` — fixture where the 14:45 bar is a Setup 1 buy: tick at 15:01 sends the exact `formatSignal` text and appends one `signals` row; tick at 15:16 with another qualifying bar sends no second signal.
  - `api error json counts as failure` — `twelve` returns 200 `{"status":"error","code":429,"message":"limit"}`: ticks at 15:01, 15:06, 15:11 → exactly one Telegram text starting `GoldBot ดึงข้อมูลไม่สำเร็จ 3 รอบติดกัน`, no signal, `GB_FAIL_COUNT` 3; a successful tick resets it to `0`. Non-JSON body behaves the same.
  - `lagging bar is caught up without duplicates` — at 15:01 the API omits the 14:45 bar (which is the qualifying one); at 15:16 it includes 14:45 and 15:00 → signal sent exactly once at 15:16.
  - `backtest writes summary` — `backtest()` with a fixture yielding ≥1 trade → `backtest` sheet contains `จำนวนไม้` and the per-trade header; no Telegram calls.
- [ ] **Step 3: Run and verify failures.**
- [ ] **Step 4: Implement `Bot.js`** per the Interfaces and algorithm above. Thai file header: how it is triggered, that it never trades, that keys live only in Script Properties. `tick()` = `runTick_(Date.now())` wrapped so any unexpected error is logged and written to `status` (never thrown silently away without a status row).
- [ ] **Step 5: Run tests** → all PASS (`node --test gold-bot/tests/*.test.mjs`).
- [ ] **Step 6: Secret scan** — `grep -rnE "[0-9]{8,}:[A-Za-z0-9_-]{30,}|apikey=[a-f0-9]{20,}" gold-bot` → no output.
- [ ] **Step 7: Commit** — `"feat(gold-bot): Apps Script shell for Twelve Data, Telegram, Sheet and triggers"`.

---

### Task 5: Thai guide, links, spec status

**Files:**
- Create: `gold-bot/README.md`
- Modify: `README.md` (root; add a "Gold Bot" link section like the existing mt5/tradingview ones)
- Modify: `docs/superpowers/specs/2026-11-30-gold-bot-apps-script-design.md` (status `รออนุมัติ` → `อนุมัติแล้ว`)

- [ ] **Step 1: Write `gold-bot/README.md`** (Thai, beginner level, numbered steps, every button name as shown in the UI):
  1. What it does / does not do (no orders; signal ≠ guarantee; Twelve Data price ≠ broker price; candle edges may differ; risk warning: $150 at 1:100 cannot hold 0.1 lot — margin ≈ gold price × 10 ÷ 100).
  2. Twelve Data: sign up free, copy API key; quick check in the browser `https://api.twelvedata.com/time_series?symbol=XAU/USD&interval=15min&outputsize=2&apikey=ใส่คีย์ของคุณ` — `values` = OK, `403`/plan message = free plan does not include it (what to do).
  3. Telegram: BotFather `/newbot` → token; send any message to the bot.
  4. New Google Sheet → ส่วนขยาย → Apps Script; create files `Logic.gs` and `Bot.gs`, paste the contents of `gold-bot/Logic.js` and `gold-bot/Bot.js`; save.
  5. การตั้งค่าโปรเจกต์ (⚙) → Script Properties: `TWELVE_DATA_KEY`, `TELEGRAM_TOKEN`; run `findChatId` (fills `TELEGRAM_CHAT_ID`); explain the Google permission screen (Advanced → Go to project).
  6. Run `setup` → expect the "ตั้งค่าเสร็จ" Telegram message; daily "ระบบพร้อม" at ~14:00 on weekdays — missing it means check `status` tab / Executions.
  7. Run `backtest` → read the `backtest` tab; what each row means; ~10–11 weeks is a small sample.
  8. Quota table (≈160 credits/day vs 800 free; backtest uses 4); how to stop (delete trigger in ทริกเกอร์ ⏰); troubleshooting table (403, 429, no Telegram, wrong chat id, permission).
  9. Never paste keys into GitHub, chat, or the Sheet.
- [ ] **Step 2: Add root README link section and update spec status.**
- [ ] **Step 3: Verify** — `node --test gold-bot/tests/*.test.mjs` → all PASS; `grep -n "อนุมัติแล้ว" docs/superpowers/specs/2026-11-30-gold-bot-apps-script-design.md` → 1 line.
- [ ] **Step 4: Commit** — `"docs(gold-bot): Thai setup guide and links"`.
