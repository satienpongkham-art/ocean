# GoldDaySetup TradingView Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Port the GoldDaySetup assistant (Setup 1 + Setup 3 signals, one per day, alerts) to a single Pine Script v6 `strategy()` that runs on TradingView desktop and mobile, plus a Thai guide.

**Architecture:** One file `tradingview/GoldDaySetup.pine`. Pure decision functions mirror `mt5/GoldDaySetup/Logic.mqh` one-to-one (same names in camelCase, same formulas). HTF data comes from `request.security` with the non-repainting `expr[1]` + `barmerge.lookahead_on` pattern. A built-in self-test mode evaluates the pure functions on the same vectors as `mt5/tests/test_logic.cpp` and shows PASS/FAIL in a table — this is the test the user can run, since Pine cannot run in this container.

**Tech Stack:** Pine Script v6 (TradingView).

**Spec:** `docs/superpowers/specs/2026-11-30-gold-day-setup-tradingview-design.md` (base rules: `docs/superpowers/specs/2026-11-30-gold-day-setup-ea-design.md` incl. แก้ไขครั้งที่ 1)

## Global Constraints

- `//@version=6`; one `strategy()` script; overlay; never connects to a broker.
- Chart must be 15-minute (`timeframe.period == "15"`); otherwise show a Thai error label and produce no signals.
- 1 point = $0.01 price move: distance = points × 0.01. SL 500, TP 1000 points.
- Lot input 0.1, contract size input 100 → strategy qty = lot × contract (10 units = 10 oz). $ risk = SL points × 0.01 × lot × contract (≈ $50).
- Time zone `"Asia/Bangkok"` for all time logic; entry window 14:00–24:00 Thai (end exclusive, 24:00 = 1440); simulated positions closed when Thai time is in [04:00, 14:00).
- One signal per Thai calendar day (key = year/month/day in Asia/Bangkok of the signal bar's time).
- Defaults: EMA trend 50 on 240 and 60, slope lookback 3; EMA pullback 20 on chart; touch 100 points; Setup 3 trend filter ON (uses 4h direction only); H4 swing lookback 50 bars, 3 latest swings per side, fractal 2 bars each side; PDH/PDL from previous daily bar; Setup 1 wins ties.
- Signals evaluated only on confirmed (closed) 15m bars (`barstate.isconfirmed`); every HTF value via `request.security(syminfo.tickerid, tf, expr[1], lookahead = barmerge.lookahead_on)`.
- Alert: `alert(msg, alert.freq_once_per_bar_close)` once per signal; message format `GoldDaySetup Setup1 BUY XAUUSD @2001.20 SL 1996.20 TP 2011.20 | เสี่ยง ≈$50 ที่ 0.1 lot` (symbol from `syminfo.ticker`, prices 2 decimals).
- Strategy cost model in `strategy()`: `commission_type = strategy.commission.cash_per_order`, `commission_value = 1.5` (≈ $0.30 spread × 10 oz split over entry+exit).
- All user-facing text (input titles, table, labels, alert tail) in Thai, except the fixed alert prefix format above.

## Review Focus

1. **Repainting** — a signal must never appear then vanish on a closed bar; all HTF via `[1]`+lookahead_on, chart signals only on `barstate.isconfirmed`. Pinned by reviewer check in Task 1 step 4.
2. **Wrong chart timeframe** (user opens 1h) → Thai error label, no signals. Pinned by Task 1 step 4 check.
3. **Window crossing midnight** (23:59 inside, 00:00 outside) → pinned by self-test vectors `inWindow(1439,840,1440)`/`inWindow(0,840,1440)` in Task 1.
4. **Second signal same day** → day key check; pinned by reviewer trace in Task 1 step 4.
5. **Swings older than 50 H4 bars** → ignored (na). Pinned by reviewer check in Task 1 step 4.

---

### Task 1: Pine Script strategy with self-test

**Files:**
- Create: `tradingview/GoldDaySetup.pine`

**Interfaces — Produces (pure functions, mirroring Logic.mqh exactly):**
```
pointsToPrice(int points) => float                     // points * 0.01
trendDir(float c, float ema, float emaPrev) => int     // +1 / -1 / 0
confirmedTrend(int dH4, int dH1) => int
isBullRejection(o, h, l, c, po, pc) => bool             // c>o and (math.min(o,c)-l >= c-o or (c>=math.max(po,pc) and o<=math.min(po,pc)))
isBearRejection(o, h, l, c, po, pc) => bool             // mirror
setup1Signal(trend, o, h, l, c, po, pc, ema20, touch) => int
setup3Signal(level, trendFilterDir, filterOn, o, h, l, c, po, pc, touch) => int
isSwingHigh(h0, h1, h2, h3, h4) => bool / isSwingLow(...)
inWindow(int m, int startMin, int endMin) => bool       // wraps when end<=start
shouldForceClose(int thaiMin, int closeMin, int startMin) => bool
pickSignal(int s1, int s3) => int
```
Read `mt5/GoldDaySetup/Logic.mqh` for the exact formulas and `mt5/tests/test_logic.cpp` for the vectors.

**Inputs (Thai titles; group "กฎ", "Setup", "เวลา", "อื่น ๆ"):** lot 0.1, contract 100, SL 500, TP 1000, useSetup1 true, useSetup3 true, setup3TrendFilter true, emaTrend 50, emaSlopeBars 3, emaPullback 20, touchPoints 100, startThai "14:00", endThai "24:00", forceCloseThai "04:00", swingLookback 50, swingCount 3 (max 3), selfTest false.

- [ ] **Step 1: Write the self-test first** — when `selfTest` is true, on `barstate.islast` evaluate every assertion from `mt5/tests/test_logic.cpp` except ThaiMinutes (not used in Pine) and ComputeStops/LotIsExact/SpreadOk (not used), and show a table `ทดสอบตัวเอง: ผ่าน N/M` plus the name of each failing check. Every vector copied exactly from the C++ test file.
- [ ] **Step 2: Implement the pure functions** listed above.
- [ ] **Step 3: Implement the strategy body:**
  - Timeframe guard (Global Constraints).
  - HTF: H4 & H1 `[close, ema, ema[slope]]` via the security pattern → `trendDir`; daily `high`, `low` of previous day; H4 swing highs/lows: inside the H4 context compute fractal on centre bar 2 (`isSwingHigh(high[4],high[3],high[2],high[1],high[0])`), take `ta.valuewhen(cond, high[2], k)` for k = 0..2 and the matching `bar_index`, discard if older than `swingLookback` H4 bars; then shift with `[1]` + lookahead_on.
  - On confirmed 15m bar inside window and not used today: s1 = setup1Signal(confirmedTrend, bar ohlc, prev o/c, ema20, pointsToPrice(touch)); s3 = first non-zero setup3Signal over [PDH, PDL, swings…] with trendFilterDir = H4 dir; dir = pickSignal.
  - On signal: mark day used; entry ref = close; SL/TP lines (entry white, SL red, TP lime, ~16 bars long) and a label with setup name; `alert()` with exact format; `strategy.entry` (id "S1"/"S3", qty = lot × contract) + `strategy.exit(loss = SL distance / syminfo.mintick, profit = TP distance / syminfo.mintick)`.
  - Force close: `strategy.close_all()` when shouldForceClose(Thai minutes, 04:00, 14:00) and position open.
  - Level lines for latest PDH/PDL (color.yellow, dashed) and H4 swings (color.blue, dotted), updated in place with `line.set_*` (no line spam).
  - Status table (top-right): เทรนด์ 4h / 1h (ขึ้น/ลง/ไม่มีเทรนด์), วันนี้: ส่งสัญญาณแล้ว/ยังว่าง, เสี่ยงต่อไม้ ≈$X ที่ L lot, สัญญาณล่าสุด.
- [ ] **Step 4: Verify (no Pine runtime here)** — self-check every built-in against the Pine v6 reference (strategy(), request.security, ta.ema, ta.valuewhen, line.new/line.set_xy1/xy2, label.new, table.new/table.cell, alert, hour/minute/year/month/dayofmonth with timezone, str.format/str.tostring with "#.00", timeframe.period, barstate.isconfirmed/islast, strategy.entry/exit/close_all, var). List them in the report. Hand-trace: one-signal-per-day key, window edges, timeframe guard, swing age cutoff, no repaint.
- [ ] **Step 5: Commit** `feat(tradingview): GoldDaySetup Pine strategy with self-test`.

### Task 2: Thai guide

**Files:**
- Create: `tradingview/README.md`
- Modify: `README.md` (one link line next to the existing MT5 link)

Sections (Thai, beginner level): what it does / doesn't (assistant only, place orders in your broker app; prices from TradingView source e.g. OANDA:XAUUSD may differ slightly from broker) · risk box (0.1 lot ≈ $50 per stop ≈ 33% of $150; margin at 1:100 ≈ $360–500 so 0.1 cannot be opened at the broker; research link `../reports/กลยุทธ์ FVG กวาดสภาพคล่อง ทองคำ.md`) · install on desktop/web: Pine Editor → paste → Save → Add to chart on OANDA:XAUUSD **15m**; on errors copy the message back · run self-test (turn on "โหมดทดสอบตัวเอง", expect ผ่านครบ) · create the alert: Alert → Condition: GoldDaySetup → "Any alert() function call" → Notifications: Notify in app → install TradingView mobile app and log in · use on mobile (open chart, the script follows your account's saved chart/layout) · daily routine · Strategy Tester: Strategy Tester tab, read Net profit / Percent profitable / Max drawdown, break-even win rate ≈35%, commission model note, send numbers back · free-plan limits (alerts, history) · input table matching the script exactly · troubleshooting (no signals: wrong timeframe / outside window / already used today / no trend).

- [ ] **Step 1:** Write README; verify every input title/default against the script.
- [ ] **Step 2: Commit** `docs(tradingview): Thai guide for mobile use` and push.
