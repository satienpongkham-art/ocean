# GoldDaySetup EA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an MT5 Expert Advisor for XAUUSD that finds Setup 1 (trend pullback to EMA 20 on M15) and Setup 3 (rejection at auto-detected levels) signals, alerts or trades them at fixed 0.1 lot with SL 500 / TP 1000 points, max one trade per day.

**Architecture:** All decision logic lives in `mt5/GoldDaySetup/Logic.mqh` as pure functions over scalars, written in the common subset of MQL5 and C++ so it is unit-tested here with g++ through a tiny shim. The EA (`mt5/GoldDaySetup.mq5`) only gathers bar/indicator data, calls Logic, and does side effects (orders, alerts, push). Chart drawing and the status panel live in `mt5/GoldDaySetup/Chart.mqh`.

**Tech Stack:** MQL5 (MT5 build 4000+), `Trade\Trade.mqh` (CTrade); g++ 13 (C++17) for logic tests.

**Spec:** `docs/superpowers/specs/2026-11-30-gold-day-setup-ea-design.md`

## Amendment 1 (2026-11-30, user decision — overrides Task 3/4 text below)

Assistant-only: no orders or closes on live/demo accounts. `InpMode`/`GDS_MODE` removed. Order/close/margin-gate code runs only when `MQLInfoInteger(MQL_TESTER)` (simulated trades for statistics). Live "used today" = signal already sent today OR user opened any position on the symbol today. Panel adds: required margin for InpLot, free margin, max affordable lot, $ risk at stop, today's P/L in $ and points (from user's deals); alerts at +TP/−SL points per day and at 04:00 Thai if a position is still open (no auto-close live). InpLot default stays 0.1. Owner's account leverage 1:100. README must describe assistant usage (user places trades manually) and the margin issue.

## Global Constraints

- Symbol: chart symbol (XAUUSD or broker variant); EA must be attached to an M15 chart (refuse to init otherwise).
- 1 point = $0.01 price move, independent of `_Digits`: `price distance = points * 0.01`.
- Lot fixed 0.1; if broker volume min/step makes 0.1 impossible → no trade + log.
- SL 500 points, TP 1000 points, both set in the same order request.
- Max one entry (AUTO) or one signal (ALERT) per server day.
- Only touch positions with magic `26113001` on the chart symbol.
- Defaults: EMA trend 50 (H4, H1), slope lookback 3 bars; EMA pullback 20 (M15); touch tolerance 100 points; entry window 14:00–24:00 Thai time; force close 04:00 Thai; server GMT offset +2; max spread 50 points; Setup 3 trend filter ON; swing lookback 50 H4 bars, 3 latest swings each side, fractal 2 bars each side; Setup 1 wins ties.
- Strategy Tester (`MQLInfoInteger(MQL_TESTER)`) always runs AUTO mode.
- Thai time = GMT+7. Thai minutes-of-day = (server minutes − offset·60 + 420) mod 1440.
- All user-facing strings (inputs comments, alerts, panel, README) in Thai.
- Logic.mqh must compile both as MQL5 and as C++17 (no MQL-only syntax: no `input`, no arrays, no `string` ops, no built-ins except MathAbs/MathMax/MathMin).

## Review Focus

1. **EA restarted mid-day after already trading** → must still know today's trade is used (read deal history by magic for AUTO; terminal GlobalVariable `GDS_<symbol>_lastSignalDay` for ALERT). Pinned by manual check in Task 4 step list.
2. **Position still open at 04:00 Thai** → closed by force-close; no new entry 04:00–14:00. Pinned by `test_force_close_window` (Task 1).
3. **Entry window crossing midnight Thai (end 24:00 = 1440)** → minute 23:59 inside, 00:00 outside. Pinned by `test_in_window_edges` (Task 1).
4. **Broker quotes gold with 3 digits** → distances still $5/$10. Pinned by `test_points_to_price` (Task 1) + EA never using `_Point` for SL/TP.
5. **No 4h trend (flat)** → no Setup 1; Setup 3 blocked when filter ON. Pinned by `test_setup3_filter_blocks_without_trend` (Task 1).

---

### Task 1: Pure logic + C++ tests

**Files:**
- Create: `mt5/GoldDaySetup/Logic.mqh`
- Create: `mt5/tests/mql_shim.h` (defines `MathAbs`, `MathMax`, `MathMin` via `<cmath>`)
- Create: `mt5/tests/test_logic.cpp` (`#include "mql_shim.h"` then `#include "../GoldDaySetup/Logic.mqh"`; minimal CHECK macro, prints `ALL PASS` and returns 0, non-zero on any failure)

**Interfaces — Produces (all in Logic.mqh):**
```
#define GDS_PRICE_PER_POINT 0.01
double PointsToPrice(int points);
int    TrendDir(double close, double ema, double emaPrev);          // +1 / -1 / 0  (close>ema && ema>emaPrev → +1; mirror → -1)
int    ConfirmedTrend(int dirH4, int dirH1);                         // equal & nonzero → that dir, else 0
bool   IsBullRejection(double o,double h,double l,double c,double po,double pc); // c>o && (min(o,c)-l >= c-o  ||  (c>=max(po,pc) && o<=min(po,pc)))
bool   IsBearRejection(double o,double h,double l,double c,double po,double pc); // mirror
int    Setup1Signal(int trend,double o,double h,double l,double c,double po,double pc,double ema20,double touch);
       // +1: trend==+1 && l<=ema20+touch && c>ema20 && IsBullRejection ; -1 mirror (h>=ema20-touch && c<ema20) ; else 0
int    Setup3Signal(double level,int trendFilterDir,bool filterOn,double o,double h,double l,double c,double po,double pc,double touch);
       // +1: l<=level+touch && c>level && IsBullRejection && (!filterOn || trendFilterDir==+1) ; -1 mirror ; else 0
bool   IsSwingHigh(double h0,double h1,double h2,double h3,double h4); // h2 strictly > all others
bool   IsSwingLow (double l0,double l1,double l2,double l3,double l4);
int    ThaiMinutes(int serverHour,int serverMinute,int serverGmtOffset);
bool   InWindow(int minute,int startMin,int endMin);                 // start<=m<end ; if end<=start wraps over midnight
bool   ShouldForceClose(int thaiMin,int closeMin,int startMin);      // InWindow(thaiMin, closeMin, startMin)
bool   SpreadOk(int spreadPoints,int maxSpreadPoints);               // spread <= max
int    PickSignal(int s1,int s3);                                    // s1!=0 ? s1 : s3
void   ComputeStops(int dir,double entry,int slPts,int tpPts,double &sl,double &tp);
bool   LotIsExact(double normalizedLot,double wanted);               // |a-b| < 1e-9
```

- [ ] **Step 1: Write failing tests** in `test_logic.cpp`, one function each:
  - `test_points_to_price`: `PointsToPrice(500)==5.0`, `PointsToPrice(1000)==10.0` (compare with 1e-9).
  - `test_trend`: `TrendDir(2010,2000,1995)==1`, `TrendDir(1990,2000,2005)==-1`, `TrendDir(2010,2000,2005)==0`; `ConfirmedTrend(1,1)==1`, `ConfirmedTrend(1,-1)==0`, `ConfirmedTrend(0,0)==0`.
  - `test_rejection`: pin bar `IsBullRejection(2000,2003,1994,2002,2001,1999)` true (wick 6 ≥ body 2); doji-ish bear candle false; engulfing `IsBullRejection(1998,2004,1997,2003,2001,1999)` true; mirror cases for bear.
  - `test_setup1`: trend +1, ema20 2000, touch 1.0, bar (2000.5,2003,2000.8,2002.5) with prev (2001,1999.5) → +1; same bar with trend 0 → 0; bar low 2001.5 (not touching) → 0; close below ema → 0.
  - `test_setup3_buy_at_support`: level 1990, filter on, dir +1, bar (1990.5,1993,1989.5,1992.5) prev (1991,1989.8) → +1.
  - `test_setup3_filter_blocks_without_trend`: same bar, filter on, dir 0 → 0; filter off, dir 0 → +1.
  - `test_swings`: `IsSwingHigh(1,2,5,3,4)` true; `IsSwingHigh(1,5,5,3,4)` false (not strict); mirror for low.
  - `test_thai_minutes`: `ThaiMinutes(9,0,2)==14*60`; `ThaiMinutes(23,0,2)==4*60`; `ThaiMinutes(19,30,3)==23*60+30`.
  - `test_in_window_edges`: `InWindow(1439,840,1440)` true, `InWindow(0,840,1440)` false, `InWindow(840,840,1440)` true, `InWindow(839,840,1440)` false; wrap `InWindow(60,1320,240)` true.
  - `test_force_close_window`: `ShouldForceClose(240,240,840)` true, `ShouldForceClose(239,240,840)` false, `ShouldForceClose(839,240,840)` true, `ShouldForceClose(900,240,840)` false.
  - `test_spread_pick_lot`: `SpreadOk(50,50)` true, `SpreadOk(51,50)` false; `PickSignal(1,-1)==1`, `PickSignal(0,-1)==-1`; `LotIsExact(0.1,0.1)` true, `LotIsExact(0.2,0.1)` false.
  - `test_stops`: `ComputeStops(1,2000.00,500,1000,sl,tp)` → sl 1995.00, tp 2010.00; dir −1 → sl 2005.00, tp 1990.00.

- [ ] **Step 2: Run** `cd mt5/tests && g++ -std=c++17 -Wall -Werror test_logic.cpp -o /tmp/gds_test && /tmp/gds_test` → expect compile FAIL (Logic.mqh missing).
- [ ] **Step 3: Implement Logic.mqh** with the signatures above. Header comment in Thai stating the file must stay MQL5/C++ compatible.
- [ ] **Step 4: Run** same command → `ALL PASS`, exit 0.
- [ ] **Step 5: Commit** `feat(mt5): pure trading logic for GoldDaySetup with C++ tests`.

### Task 2: Chart drawing + status panel

**Files:**
- Create: `mt5/GoldDaySetup/Chart.mqh`

**Interfaces — Produces:**
```
#define GDS_PREFIX "GDS_"
void ChartDrawLevel(string name, double price, color clr);     // OBJ_HLINE, dashed, non-selectable
void ChartClearLevels();                                         // delete objects with prefix GDS_LVL_
void ChartDrawSignal(datetime t, int dir, double entry, double sl, double tp, string setupName); // arrow + 3 OBJ_TREND segments (t → t+4h), names GDS_SIG_<t>_*
void ChartUpdatePanel(string text);                              // OBJ_LABEL lines GDS_PNL_0..n, top-left, multi-line split on "\n"
void ChartRemoveAll();                                           // ObjectsDeleteAll(0, GDS_PREFIX)
```
Colors: PDH/PDL `clrGold`, H4 swings `clrDodgerBlue`, entry `clrWhite`, SL `clrRed`, TP `clrLime`; buy arrow code 233, sell 234.

- [ ] **Step 1:** Implement the five functions. No logic beyond object handling.
- [ ] **Step 2: Verify** — cannot compile here; self-check every built-in against MQL5 docs signatures (`ObjectCreate(0,name,type,0,t,price)`, `ObjectSetInteger`, `ObjectsDeleteAll(0,prefix)`). Note in commit that compile is pending user's MetaEditor.
- [ ] **Step 3: Commit** `feat(mt5): chart levels, signal markers and status panel`.

### Task 3: EA main — data, signals, alerts, trading

**Files:**
- Create: `mt5/GoldDaySetup.mq5` (`#property strict` not needed in MQL5; `#include <Trade\Trade.mqh>`, `#include "GoldDaySetup/Logic.mqh"`, `#include "GoldDaySetup/Chart.mqh"`)

**Interfaces — Consumes:** everything from Tasks 1–2.

**Inputs (Thai comments, defaults from Global Constraints):**
`enum GDS_MODE {MODE_ALERT_ONLY /*แจ้งเตือนอย่างเดียว*/, MODE_AUTO_TRADE /*เปิดออเดอร์เอง*/};`
`InpMode=MODE_ALERT_ONLY, InpLot=0.1, InpSLPoints=500, InpTPPoints=1000, InpUseSetup1=true, InpUseSetup3=true, InpSetup3TrendFilter=true, InpEmaTrend=50, InpEmaSlopeBars=3, InpEmaPullback=20, InpTouchPoints=100, InpStartThai="14:00", InpEndThai="24:00", InpForceCloseThai="04:00", InpServerGmtOffset=2, InpMaxSpreadPoints=50, InpSwingLookback=50, InpSwingCount=3, InpPush=true, InpMagic=26113001`

**Behaviour:**
- `OnInit`: reject if `_Period != PERIOD_M15` (Alert in Thai, `INIT_PARAMETERS_INCORRECT`); create `iMA` handles (H4 & H1 EMA trend, M15 EMA pullback, `MODE_EMA`, `PRICE_CLOSE`); parse "HH:MM" inputs to minutes (24:00 → 1440); set `trade.SetExpertMagicNumber`.
- `OnTick`: every tick → force-close check (ShouldForceClose on Thai minutes from `TimeCurrent()`) closing own positions; panel refresh at most once per second. On new M15 bar only (compare `iTime(_Symbol,PERIOD_M15,0)` with stored) → signal pass:
  1. Skip if `UsedToday()`, outside window, spread not OK (`SymbolInfoInteger(SYMBOL_SPREAD)` converted to $0.01 points via `spread*_Point/0.01`).
  2. Trend: H4 & H1 `TrendDir(close[1], ema[1], ema[1+InpEmaSlopeBars])`.
  3. Bar 1 & bar 2 of M15 via `CopyRates`; ema20 at bar 1.
  4. s1 = Setup1Signal if enabled. s3 = first nonzero Setup3Signal over levels (PDH, PDL from `iHigh/iLow(_Symbol,PERIOD_D1,1)` + H4 swings found by scanning bars 3..InpSwingLookback with IsSwingHigh/Low on bars i-2..i+2, newest first, up to InpSwingCount each).
  5. dir = PickSignal; if 0 return.
  6. entry = ask (buy) / bid (sell); ComputeStops; draw signal; build Thai message `"[GoldDaySetup] Setup1 BUY XAUUSD @2001.20 SL 1996.20 TP 2011.20"`; Alert + SendNotification (if InpPush and not tester).
  7. Effective mode = tester ? AUTO : InpMode. AUTO: normalize lot to `SYMBOL_VOLUME_STEP` within min/max, require LotIsExact; `OrderCalcMargin` ≤ `ACCOUNT_MARGIN_FREE` else Alert "เงินไม่พอค้ำออเดอร์ 0.1 lot"; check SL distance ≥ `SYMBOL_TRADE_STOPS_LEVEL*_Point` else skip+Print; `trade.Buy/Sell(lot,_Symbol,0,sl,tp,"GDS Setup1")`. Mark day used in both modes.
- `UsedToday()`: AUTO → `HistorySelect(dayStart, TimeCurrent())` and any deal with magic & `DEAL_ENTRY_IN`, or an open own position; ALERT → GlobalVariable `GDS_<symbol>_lastSignalDay == dayStart`. `dayStart` = server midnight of `TimeCurrent()`.
- Level lines redrawn on each new D1 bar and new H4 bar via ChartClearLevels + ChartDrawLevel.
- Panel text: trend H4/H1 (ขึ้น/ลง/ไม่มีเทรนด์), mode, "วันนี้: ใช้ไม้แล้ว/ยังว่าง", spread, today's P/L from own deals.
- `OnDeinit`: release handles, ChartRemoveAll.

- [ ] **Step 1:** Implement per above.
- [ ] **Step 2: Verify logic still passes** `cd mt5/tests && g++ -std=c++17 -Wall -Werror test_logic.cpp -o /tmp/gds_test && /tmp/gds_test` → `ALL PASS`.
- [ ] **Step 3: Self-review** against the spec's anti-goals: every order call passes non-zero sl & tp; lot only from InpLot path; no code path opens a second trade when UsedToday() is true; force-close and history scan filter by magic + symbol.
- [ ] **Step 4: Commit** `feat(mt5): GoldDaySetup EA with alert/auto modes`.

### Task 4: Thai README + user verification checklist

**Files:**
- Create: `mt5/README.md`
- Modify: `README.md` (one line linking to `mt5/README.md`)

Sections (Thai): what it does + risk warning (0.1 lot on $150 ≈ 33% per losing day) · install (copy `GoldDaySetup.mq5` and folder `GoldDaySetup/` into `MQL5/Experts/`, compile F7 in MetaEditor, send errors back) · enable push (Tools › Options › Notifications › MetaQuotes ID from phone app) · check server GMT offset (compare Market Watch time with GMT; winter usually +2, summer +3) · Strategy Tester steps (XAUUSD, M15, "Every tick based on real ticks", ≥1 year, deposit 150, leverage as broker) · what to check in results: no day with >1 trade, all lots 0.1, every trade has SL/TP, no position open past 04:00 Thai · restart test: attach, wait for a signal, remove & reattach EA same day → no second signal · demo ≥2 weeks in alert mode before switching `InpMode` to เปิดออเดอร์เอง · input table with Thai descriptions.

- [ ] **Step 1:** Write README.
- [ ] **Step 2:** Run logic tests once more → `ALL PASS`.
- [ ] **Step 3: Commit** `docs(mt5): Thai install and testing guide` and push branch.
