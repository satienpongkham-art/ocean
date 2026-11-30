# Codable Rules for Sweep → Displacement → FVG → Retrace (ICT/SMC) and XAUUSD M15 Parameters

Research date: 2026-11-30. Research limits: this session's network blocked direct fetches of tradingview.com, luxalgo.com, mql5.com, goldsnipersignals.com, xauusdglobal.com and rmclub.org. Only GitHub raw content could be fetched in full; it was used to read the open-source `smartmoneyconcepts` Python library. Everything else comes from search-engine summaries of those pages. Those figures are cited, but they come from secondary summaries, not page text I read myself. The user's context: MT5, XAUUSD, 0.1 lot, SL 500 points ($5), TP 1000 points ($10), max 1 trade/day, timeframes M15/H1/H4.

---

## Q1. Exact 3-candle FVG definition, size filters, displacement filters, mitigation/fill and expiry

### Takeaway
Everyone agrees on the base rule. For a bullish FVG, high[candle1] < low[candle3]; for a bearish FVG, low[candle1] > high[candle3]; the zone is the gap between those two prices. Everything else varies by author and has no canonical value: size thresholds, displacement filters, mitigation (touch vs 50% "CE" vs close-through) and expiry. A codable spec therefore has to choose them explicitly.

### Cited Findings
**Base definition (widely agreed)**
- `smartmoneyconcepts` library (v0.0.27) docstring: "A fair value gap is when the previous high is lower than the next low if the current candle is bullish". The bearish case is the mirror. The library returns `top`/`bottom` for each FVG — [smartmoneyconcepts smc.py (GitHub raw)](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)
- LuxAlgo "Fair Value Gap" (open-source TradingView script) adds a middle-candle close condition. Bullish: `low > high[2]` AND `close[1] > high[2]` AND `(low - high[2]) / high[2] > threshold`. Bearish is the mirror (`high < low[2]`, `close[1] < low[2]`, `(low[2] - high) / high > threshold`) — [TradingView LuxAlgo FVG (search summary)](https://www.tradingview.com/script/jWY4Uiez-Fair-Value-Gap-LUX). The bearish formula is the mirror; the search summary said the bearish rules follow the same format.
- LuxAlgo threshold: the manual "Threshold %" input is divided by 100 (0.5 = 0.5% of price). "Auto" mode uses a cumulative mean of bar range relative to the low (`cum((high-low)/low)/bar_index`), "only keeping more volatile FVG's". The changelog says auto was later loosened to allow more FVGs. The license is CC BY-NC-SA 4.0 — [TradingView LuxAlgo FVG](https://in.tradingview.com/script/jWY4Uiez-Fair-Value-Gap-LuxAlgo)

**Join/merge rule (one library's variant)**
- `smartmoneyconcepts` `join_consecutive=True` merges adjacent same-direction FVGs: `top[i+1] = max(top[i], top[i+1])`, `bottom[i+1] = min(bottom[i], bottom[i+1])`, and drops the earlier one — [smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)

**Mitigation definitions (they conflict)**
- `smartmoneyconcepts`: a bullish FVG is "mitigated" at the first bar (searching from i+2) where `low <= top`. A bearish one is mitigated where `high >= bottom`. So any wick touch of the near edge counts — [smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)
- Consequent Encroachment (CE) = the 50% midpoint of the FVG (ICT also applies "50%" to other PD arrays and to long-bodied displacement candles) — [innercircletrader.net CE](https://innercircletrader.net/tutorials/ict-consequent-encroachment/); [traderthabza CE](https://traderthabza.com/writing/consequent-encroachment)
- One indicator (EmpArchitect CE Map) marks the zone mitigated when a wick touches the midline. Another source says full mitigation is a close beyond the FVG boundary — [TradingView EmpArchitect CE Map](https://www.tradingview.com/script/F2g55r36-ICT-Consequent-Encroachment-Map-EmpArchitect/); [xbtfx CE explained](https://xbtfx.com/blog/consequent-encroachment-explained/)
- Inversion FVG (IFVG): one educational site requires a body close through the entire gap. After that, a bullish FVG becomes resistance (and a bearish one support) — [ictkillzone inversion FVG](https://www.ictkillzone.com/ict-inversion-fvg)

**Displacement/size filters (individual authors' defaults, not standard)**
- FibAlgo ICT Displacement: body ≥ 1.5 × ATR(14) by default, plus a body/range ratio filter defaulting to 65% — [TradingView FibAlgo Displacement](https://www.tradingview.com/script/9OYOAKNU-FibAlgo-ICT-Displacement/)
- SecondBell "FVG – Significant Displacement": a lower threshold, about 0.7 × ATR — [TradingView SecondBell](https://www.tradingview.com/script/PsBN8tD2-Fair-Value-Gaps-Significant-Displacement/)
- Other published FVG scripts: middle-candle body > 1.15 × the 14-bar average body; minimum gap ≥ 0.15 × ATR — [TradingView FVG scripts list](https://in.tradingview.com/scripts/fvg/page-3/?script_type=indicators&script_access=all)
- A commercial cTrader FVG product exposes ATR period, ATR multiplier for gap size, and displacement body % as separate inputs — [cTrader FVG Advanced](https://ctrader.com/products/4953)
- Silver Bullet guides say that an FVG made of "slow, overlapping, low-volume candles" is not an institutional footprint. Without decisive displacement that breaks structure, they skip it — [search summary of Silver Bullet guides, e.g. theinnercircletraders.com](https://www.theinnercircletraders.com/ict-silver-bullet-strategy/)

### Inferences
- **Recommended codable FVG spec for an MQL5 EA, on closed bars only, with index 1 = last closed bar.** c3 = bar[1], c2 = bar[2], c1 = bar[3].
  - BullFVG: `Low[1] > High[3]` AND `Close[2] > High[3]` (LuxAlgo-style middle close). Zone: `bottom = High[3]`, `top = Low[1]`, `CE = (top+bottom)/2`.
  - BearFVG: `High[1] < Low[3]` AND `Close[2] < Low[3]`. Zone: `top = Low[3]`, `bottom = High[1]`.
  - Size filter: `(top - bottom) >= MinGapATR × ATR(14, M15)`, with MinGapATR starting at 0.15–0.25. On gold an absolute floor (e.g. ≥ $0.80–1.00) also helps against spread noise. A % of price filter is less useful because gold's price has changed so much in 2025–26 (see Q5).
  - Displacement filter on c2: `|Close[2]-Open[2]| >= DispBodyATR × ATR(14)` with DispBodyATR between 1.0 and 1.5, AND `|Close[2]-Open[2]| / (High[2]-Low[2]) >= 0.6`, AND the body direction matches the FVG direction.
  - Evaluate ATR at bar[2] (`iATR` buffer shift 2) to avoid using the FVG bar's own range.
- **State machine per FVG.** States: ACTIVE, then TOUCHED (price enters the zone; this is the entry trigger), then MITIGATED (price reaches CE or the far edge, whichever rule you chose), and then either INVALIDATED (a body close beyond the far edge, i.e. inversion) or EXPIRED.
  - Recommend: entry = limit at the near edge or at CE. Invalidation = an M15 close beyond the far edge. No canonical expiry was found (see Gaps). A practical choice is to expire unfilled FVGs after N bars (e.g. 8–16 M15 bars = 2–4 h) or at the end of the kill zone.
- smc-library "mitigation" (`low <= top`) is effectively the "first touch" event. Use it as the entry trigger, not as invalidation.

### Gaps
- I could not read the LuxAlgo source itself (tradingview.com and luxalgo.com were blocked). Its exact mitigation rule is unverified; from memory it is "close beyond the far side", but I could not confirm this.
- I found no authoritative ICT rule for FVG expiry (bars or time). Every expiry value is a design choice.
- I found no consensus on whether the middle-candle close condition is required. The smc library does not use it; LuxAlgo does.

---

## Q2. Coding a liquidity sweep (swing/fractal, PDH/PDL, Asian range; close-back, bars, depth)

### Takeaway
The common core is a wick beyond a reference level, followed by a close back on the original side. The reference level is a confirmed swing/fractal, PDH/PDL, or a session (Asian) high/low. Variants differ on three points: wick-only vs wick-plus-close, minimum and maximum penetration (often in ATR), and how many bars the close-back may take.

### Cited Findings
- Search summary of TradingView/community sweep scripts:
  - A bearish (high-side) sweep is a bar whose wick trades above a recent swing high and whose close is back below it. The bullish sweep is the mirror.
  - One example uses the highest high of the prior 20 candles as the level. Pivot-based versions confirm pivots only after the right-side bars close, so they "cannot be used on the bar where it forms".
  - Variants: wick-plus-close (default) vs wick-only mode; a minimum penetration such as "0.2 ATR"; a reclaim window ("close must reclaim the level within N bars of the wick").
  - Sources: [QuantAlgo Liquidity Sweep Detector](https://www.tradingview.com/script/9HQHCV2q-Liquidity-Sweep-Detector-QuantAlgo/); [Liquidity Sweep v2](https://www.tradingview.com/script/np2XeabS-Liquidity-Sweep-v2/); [GitHub liquidity-sweep-reversal-strategy.pine](https://github.com/mitchell-917/tradingview-pinescript-lab/blob/master/strategies/liquidity-sweep-reversal-strategy.pine); [prop-ledger sweep detector](https://prop-ledger.org/learn/paper/indicator-liquidity-sweep-detector)
- `smartmoneyconcepts` swing definition: "the current high is the highest high out of the swing_length amount of candles before and after". The code doubles the window and uses a centered rolling max/min. The default `swing_length=50` is far too slow for M15 entries — [smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)
- `smartmoneyconcepts.liquidity()`: "multiple highs within a small range of each other" (equal highs/lows). The range is `(max high − min low of dataset) × range_percent` (default 0.01). A level is recorded only if the group has more than one swing. It is "swept" at the first later bar where `high >= range_high` (or `low <= range_low`). Note that this sweep test is wick-only, with no close-back — [smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)
- `smartmoneyconcepts.previous_high_low(time_frame)`: resamples to a higher TF (e.g. 1D, 4H) and gives the previous period's high/low, plus `broken_high/low` flags when the cumulative high/low exceeds them — [smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)
- Daily-bias guides list draw-on-liquidity candidates as the previous day high/low, previous week high/low, old daily swings and untouched gaps — [ictkillzone daily bias](https://www.ictkillzone.com/ict-daily-bias); [forexmt4systems daily bias checklist](https://forexmt4systems.com/education/smart-money-concepts/ict-daily-bias/)
- `smartmoneyconcepts.sessions()` default Asian kill zone is 00:00–04:00 UTC — [smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)

### Inferences
- **Recommended MQL5 sweep spec for M15 (bullish setup = sell-side sweep; bearish is the mirror).**
  - Reference levels L, any of:
    - (a) the latest confirmed M15 fractal low with `k` = 2–5 bars each side (MT5 iFractals uses k = 2), still unswept, formed within the last 20–96 bars;
    - (b) PDL (previous D1 low);
    - (c) the Asian-session low, using 00:00–06:00 GMT as an Asian range (several definitions exist; the smc lib uses 00:00–04:00 UTC as the "kill zone").
  - Sweep bar s: `Low[s] < L − MinPen`, with MinPen = 0 to 0.1 × ATR (or $0.30–0.50 on gold to beat spread noise).
  - Depth cap: `L − Low[s] <= MaxPenATR × ATR`, with MaxPen around 1.0–1.5 ATR. A deeper break is treated as a real breakout, not a raid.
  - Close-back: `Close[s] > L` (same bar), or a relaxed version where some `Close[s+j] > L` for j ≤ 2–3 bars and no close below `Low[s]` in between.
  - Record `sweepExtreme = min(Low over the sweep bars)`, used for the SL.
- Require the sweep inside, or shortly before, the kill zone (see Q4). This matches the Silver Bullet guides in Q3.
- Equal-lows liquidity (smc `liquidity()`) can be a higher-quality target than a single fractal. For M15 a tolerance of e.g. 0.05–0.1 × ATR(D1) or about $1–3 on gold is more practical than 1% of the dataset range.

### Gaps
- I found no authoritative ICT numbers for minimum/maximum sweep depth or the close-back bar count. All the values above are design choices informed by script defaults.
- I could not verify the exact Asian-range hours that gold-specific ICT educators use; definitions vary (00:00–04:00 UTC in smc lib; others use 19:00–00:00 NY).

---

## Q3. Sequence logic: sweep → displacement/MSS (CHoCH) → FVG in the displacement leg → retrace entry; time limits

### Takeaway
Third-party ICT sources consistently describe the Silver Bullet / 2022-style model as follows. Liquidity is swept; a displacement leg breaks a short-term swing (MSS) and leaves an FVG; entry comes on the retrace into the first FVG of that leg, targeting opposite liquidity. Time limits are loose: the setup should complete within a one-hour or kill-zone window. No primary ICT document defines exact bar counts.

### Cited Findings
- Silver Bullet core sequence (third-party summaries, 10–11 AM New York window): liquidity sweep, then displacement creating an FVG (one guide says it must also break structure = MSS), then entry on the retrace into that FVG, targeting the opposing liquidity pool — [ictkillzone Silver Bullet](https://www.ictkillzone.com/ict-silver-bullet); [theinnercircletraders Silver Bullet](https://www.theinnercircletraders.com/ict-silver-bullet-strategy/); [chartinglens](https://chartinglens.com/blog/ict-silver-bullet-strategy)
- Sources conflict on sweep timing. One says liquidity taken before 10:00 AM and the FVG "must form during or immediately before the window". Another says the sweep must happen "inside or immediately preceding" the 10–11 window. Several say "an FVG alone, without a preceding sweep within the same window, is not a Silver Bullet" — [search summary of Silver Bullet guides](https://www.ictkillzone.com/ict-silver-bullet)
- Filters reported: skip days with no clear displacement by 10:30 AM, major news, or Fed days — [alphatradecircle Silver Bullet guide](https://alphatradecircle.com/blog/ict-silver-bullet-strategy-guide)
- `smartmoneyconcepts.bos_choch` (a codable structure definition):
  - Bullish BOS when the last 4 swings alternate `[-1,1,-1,1]` with `L[-4] < L[-2] < L[-3] < L[-1]` (higher lows/higher highs).
  - Bullish CHoCH when the same alternation holds with `L[-1] > L[-3] > L[-4] > L[-2]`.
  - Break confirmed when `close` (if `close_break=True`) or `high` exceeds the level after i+2 — [smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)
- No source found gives tested performance data or primary ICT bar-count rules — [search summary](https://www.quantum-algo.com/blog/guides/ict-silver-bullet-strategy-complete-guide/)

### Inferences
- **Recommended state machine (bullish; bearish mirrored), M15, evaluated on each new closed bar.**
  1. `WAIT_SWEEP`: detect a sell-side sweep (Q2) of PDL / Asian low / M15 fractal low, in the H1/H4 bias direction (Q6). Store `sweepBar`, `sweepExtreme`.
  2. `WAIT_MSS`: define `mssLevel` = the highest high of the most recent confirmed M15 fractal high (k = 2) that formed before the sweep and above it (the swing that created the down-leg into the sweep). MSS occurs when `Close > mssLevel` within `MaxBarsSweepToMSS` (suggested 3–8 M15 bars, ≤ 2 h). Requiring a close-break (smc `close_break=True`) is stricter than a wick break. If price makes a new low below `sweepExtreme` first, reset.
  3. `FIND_FVG`: scan bars from `sweepBar+1` to the MSS bar (+1 or +2 bars) for a BullFVG passing the Q1 filters. Take the first (ICT "first presented FVG") or the largest; the guides favor the first. If none, reset.
  4. `WAIT_RETRACE`: place a buy limit at the FVG top (near edge) or CE, valid for `MaxBarsFVGToEntry` (suggested 4–16 bars, or until the kill zone ends). Cancel if an M15 bar closes below the FVG bottom (invalidation), or if price hits TP-equivalent before filling (the move left without a retrace).
  5. `IN_TRADE`, then `DONE` for the day (max 1 trade/day).
- Overall time cap: the sweep and FVG should fall in the same session/kill zone. The total sweep-to-entry span should be ≤ 3–4 h (12–16 M15 bars).
- Use only closed bars and confirmed fractals (fractal confirmation lag = k bars) to avoid repainting/lookahead in backtests.

### Gaps
- I found no primary-source (ICT video/transcript) specification for MSS swing size or time limits; the bar counts above are my own suggestions.
- Whether the MSS must be a close vs wick break is not agreed (smc lib offers both).

---

## Q4. Stops, targets, kill zones/session times for gold in GMT

### Takeaway
Conventional ICT-style stops go beyond the sweep extreme (structural) or beyond the FVG's far edge (tighter). Targets are opposite liquidity (PDH, session high, equal highs) or a fixed R. Kill zones are defined in New York local time (London 02:00–05:00, NY AM 07:00–10:00, Silver Bullet 10:00–11:00). The GMT equivalents shift by one hour with US DST. As of 30 Nov 2026 the US is on EST (UTC−5).

### Cited Findings
- Silver Bullet guides: the FVG from the displacement is the entry, "targeting the opposing liquidity pool" — [ictkillzone Silver Bullet](https://www.ictkillzone.com/ict-silver-bullet)
- Gold-scalping blogs on stop sizing vs ATR: one suggests SL = 1.5 × M15 ATR, another a minimum of 0.5 × ATR from entry to avoid noise stops — [fortraders.com](https://fortraders.com/blog/what-is-the-best-trading-timeframe-for-prop-challenges); [scalping-algo.com](https://blog.scalping-algo.com/blog/gold-scalping-strategy)
- Kill zones in New York time: London open 02:00–05:00, New York AM 07:00–10:00 — [LuxAlgo killzones (search summary)](https://www.luxalgo.com/library/concept/killzones/); [Equiti ICT kill zones](https://www.equiti.com/sc-en/news/trading-ideas/ict-kill-zones-explained-why-london-and-new-york-sessions-matter-to-traders/); [innercircletrader.net kill zones](https://innercircletrader.net/tutorials/master-ict-kill-zones/)
- One TradingView timetable lists "London 2–5 AM EST / 6–9 AM GMT" and "New York 7–9 AM EST / 11 AM–1 PM GMT". Those GMT values are only right under US daylight time — [TradingView kill zone idea](https://www.tradingview.com/chart/GBPUSD/DwTiizkL-Master-Forex-Trading-with-ICT-Kill-Zones-2024-Guide)
- `smartmoneyconcepts.sessions()` hard-codes UTC kill zones: Asian 00:00–04:00, London open 06:00–09:00, New York 11:00–14:00, London close 14:00–16:00. These match NY-time windows only during US DST — [smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)
- Silver Bullet window 10:00–11:00 AM New York — [ictkillzone Silver Bullet](https://www.ictkillzone.com/ict-silver-bullet)
- Gold-specific blogs: the London–NY overlap is the most liquid window for XAUUSD, around 13:00–16:00/17:00 GMT/UTC. One warns that the first 15 minutes after the London and NY opens often bring stop sweeps — [claudemarketplaces xauusd skill](https://claudemarketplaces.com/skills/huynguyen03dev/xauusd-trading/xauusd-trading); [fxnx volatility traps](https://fxnx.com/en/blog/gold-trading-strategy-how-to-master-xauusd-volatility-traps); [fxnx 2026 sessions](https://fxnx.com/en/blog/2026-forex-sessions-mastering-efficiency-shift)
- US DST runs from the second Sunday of March to the first Sunday of November — [search summary, kill zone sources](https://www.litefinance.org/blog/for-beginners/trading-strategies/ict-killzones/)

### Inferences
- **Kill-zone table in GMT, computed from the NY-time definitions above.**
  - Winter (EST, UTC−5; in force now, from 1 Nov 2026 to 8 Mar 2027):
    - London KZ 07:00–10:00 GMT
    - NY AM KZ 12:00–15:00 GMT
    - Silver Bullet 15:00–16:00 GMT
    - Asian 00:00–04:00/05:00 GMT (varies)
  - Summer (EDT, UTC−4): London 06:00–09:00 GMT, NY AM 11:00–14:00 GMT, Silver Bullet 14:00–15:00 GMT.
  - Code: convert the bar time with `TimeGMT()`, or the broker offset `TimeTradeServer() - TimeGMT()`, then to New York time with a US-DST function. Many MT5 brokers run server time at GMT+2/+3 following US DST. That is common practice, not confirmed for the user's broker, so verify it.
- **Stop options, ranked by structural validity.**
  - (A) `SL = sweepExtreme − buffer`, with buffer = spread + $0.30–0.50.
  - (B) `SL = FVG far edge − buffer`.
  - (C) fixed $5.
- **Target options.**
  - (A) nearest opposite liquidity (session high, PDH, M15 fractal high/equal highs);
  - (B) fixed 2R;
  - (C) a hybrid that only takes trades where the opposite liquidity is ≥ $10 from entry (so a fixed 1000-point TP is realistic).

### Gaps
- No primary ICT timetable in GMT was obtainable (luxalgo.com and tradingview.com pages could not be fetched directly).
- No study shows which stop convention performs best on gold.

---

## Q5. Gold-specific numbers (2025–2026): ATR, FVG sizes, and whether a fixed $5 SL / $10 TP fits

### Takeaway
Gold's 2025–2026 volatility regime is far above historical norms.
- Daily range: about $60 average in 2025, and about $75–120 daily ATR in late 2026, at prices of roughly $3,500–4,300 (sources conflict).
- M15 ATR: reliable data is scarce. One dated 2026 data point is about $7, and a √time estimate from a $120 daily ATR gives about $12.
- Fit with $5 / $10: displacement candles are by definition ≥ 1–1.5 ATR, so a structural stop beyond the sweep extreme will usually be well over $5. A fixed $5 SL is under 1 × M15 ATR in 2026 conditions, which is tight. The $10 TP (2R) is reachable inside one kill zone.
- Practical rule: skip any setup whose structural (or FVG-far-edge) stop exceeds $5, rather than forcing a $5 stop inside the structure.

### Cited Findings
**Daily range / ATR**
- 2025 XAUUSD daily high-low range: average $60.70 (1.73% of price), median $51.22, over 258 sessions. A second analysis using 1-minute data gives $60.41 — [MQL5 blog, "Average Daily Range of XAUUSD in 2026…", 28 Oct 2026 (search summary)](https://www.mql5.com/en/blogs/post/778649); [goldsnipersignals XAUUSD volatility (search summary)](https://goldsnipersignals.com/xauusd-volatility/)
- Mid-November 2026:
  - One session had a range of $114.62 (2.97% of open), against a 30-day median range of $76.19 (1.87%). Five of the 30 days had a range above 1.5× the median — [MQL5 blog, Gold 13–18 Nov 2026 (search summary)](https://www.mql5.com/en/blogs/post/781251)
  - 14-day ATR $75.82/oz on 3 Nov 2026 — [RM Intelligence gold macro report 2026-11-03 (search summary)](https://rmclub.org/research/gold-macro-report/2026-11-03)
  - 27 Nov 2026 range $127.70, about 1.18× the 20-session average of $107.94 — [alqanaas gold price 2026-11-27 (search summary)](https://alqanaas.com/en/gold-price/daily/2026-11-27)
- ThinkMarkets: daily ATR "around $120", and "daily ranges of $150–$200 now routine in 2026" — [ThinkMarkets gold strategy 2026](https://www.thinkmarkets.com/en/trading-academy/commodities/gold-trading-strategy-2026/)

**Price level (sources conflict)**
- One source has gold at $3,521 on 20 Nov 2026, down 37% from a January 2026 record of $5,595. This is single-source and unverified — [originalpricing gold Nov 2026](https://originalpricing.com/gold-price-november-2026/)
- Other pages show about $4,100 in early November, about $3,650 in late November, and one cites about $4,328. The 27 Nov range was roughly 3,557–3,685 — [search summary across xauusdglobal / investing.com / alqanaas](https://www.xauusdglobal.com/gold-price-history/2026/11/)

**M15 ATR (sparse and conflicting)**
- About 6.98 on 24 Sept 2026 — [aimpatfx gold scalping 2026](https://www.aimpatfx.com/en/blog/scalping-oro-xauusd-horario-gestion-riesgo)
- "Typical" $3.50–5.50 (undated, likely from an earlier regime) — [fortraders.com](https://fortraders.com/blog/what-is-the-best-trading-timeframe-for-prop-challenges)
- A broker guide's own example ($2.80) is inconsistent with its recommended buffers, so it is unreliable — [fxnx XAUUSD stop distance](https://fxnx.com/en/blog/xauusd-stop-distance-size-stops-measured-gold-volatility)
- Investing.com showed ATR(14) of about 20.86 on 30 Nov 2026 with the timeframe unstated — [Investing.com XAU/USD technical](https://www.investing.com/currencies/xau-usd-technical)

**Session ranges**
- London/NY overlap about $30–55+ vs Asian about $8–14 (one blog, likely an earlier regime) — [fxnx XAUUSD trading hours](https://fxnx.com/en/blog/xauusd-trading-hours-session-range-spread-cost-windows)

### Inferences
- **Point/dollar arithmetic.**
  - On a 2-digit XAUUSD quote (`_Point` = 0.01), 500 points = $5.00 of price. With a 100-oz contract, 0.1 lot = 10 oz, so SL is about $50 and TP about $100 per trade.
  - On a 3-digit broker (`_Point` = 0.001), 500 points = only $0.50. Code the SL/TP in price dollars (`5.0`, `10.0`), not points, and read `SYMBOL_TRADE_CONTRACT_SIZE` / `SYMBOL_DIGITS`.
- **M15 ATR estimate for late 2026.** A daily ATR of $75–120 scaled by √(1/96) ≈ 0.10 gives about $7.5–12 per average M15 bar. The one dated reading (about $7, Sept 2026) is consistent with this. Kill-zone bars run above average and Asian bars below. Working assumption: M15 ATR(14) of about $6–12 in kill zones in the current regime. A gold-specific backtest/export is still needed to confirm it.
- **Implied structure sizes with the Q1 filters at ATR ≈ $8.**
  - Displacement body ≥ 1.0–1.5 ATR, so $8–12.
  - Minimum FVG ≥ 0.15–0.25 ATR, so $1.2–2. Typical FVGs inside a strong displacement are probably 0.3–0.8 ATR ($2.5–6.5); this is an estimate, as no gold FVG-size study was found.
  - Sweep-extreme stop distance from an FVG entry is about (displacement leg below the FVG) + (sweep wick) + buffer, often $8–20. So **a structural stop beyond the sweep will usually exceed $5**.
- **Recommendation for fixed SL 500 / TP 1000.**
  - (1) Compute `structSL = entry − (sweepExtreme − buffer)`. If `structSL ≤ $5`, take the trade with SL = $5 fixed (the stop then sits beyond the structure, so it is valid).
  - (2) Otherwise compute `fvgSL = entry − (FVG.bottom − buffer)` with entry at the FVG top or CE. If `fvgSL ≤ $5`, a $5 fixed stop covers the FVG far edge; this is acceptable but weaker, since price can wick to the sweep zone.
  - (3) Otherwise skip. Do not place a $5 stop inside the FVG, where an ordinary retrace through CE would stop it out.
  - Expect (1) to be rare in a $75–120 daily-ATR regime and (2) to be the typical qualifying case. Also add `if ATR(14,M15) > X` (e.g. > $10) then skip, since a $5 stop is then under 0.5 ATR, the minimum one blog suggests.
- **TP feasibility.** A $10 target is about 1–1.5 M15 ATRs, and below one session's typical range ($30+ in London/NY). It is reachable, but check that the nearest opposite liquidity is ≥ $10 away; otherwise the fixed TP overshoots the logical target.
- **Alternative (not in the user's spec).** Detect the sweep/FVG on M5/M1 inside the M15 structure so that structural stops fit $5. This changes the timeframe set and should be backtested separately.

### Gaps
- No authoritative, dated M15 ATR series for XAUUSD in 2025–2026 was obtainable (mql5.com and the gold data sites were blocked). The $6–12 range is an estimate and should be verified with `iATR(_Symbol, PERIOD_M15, 14)` over 2026 history.
- No published statistics were found on typical FVG sizes or sweep depths for gold M15.
- The gold price level for Nov 2026 is inconsistent across sources ($3,500–4,300), and the Jan 2026 record of $5,595 rests on one source.

---

## Q6. Making the 1h/4h directional bias codable

### Takeaway
ICT bias is a discretionary top-down judgment with no canonical algorithm. The recurring ingredients are HTF market structure (BOS/CHoCH direction), the premium/discount position within a dealing range (the 50% equilibrium), and the draw on liquidity (which nearby untaken HTF high/low price is heading to). These can be scored mechanically. The one published algorithmic example (JSONFX Daily Bias) scores premium/discount plus which previous-day extreme is still unswept.

### Cited Findings
- **Dealing range and premium/discount.** A dealing range runs between a swing high and a swing low; one source says both swings should have swept liquidity. Above 50% is premium (favor shorts), below 50% is discount (favor longs), and 50% is equilibrium — [liquidityscan dealing range](https://liquidityscan.io/blog/how-to-draw-a-dealing-range-in-ict-correctly); [forexmt4systems premium/discount](https://forexmt4systems.com/education/smart-money-concepts/premium-and-discount/); [forexmt4systems dealing range](https://forexmt4systems.com/education/smart-money-concepts/ict-dealing-range/)
- **Top-down nesting.** Higher timeframes give the dominant range and bias, and a lower-timeframe range is nested inside discount/premium for entries — [forexmt4systems dealing range](https://forexmt4systems.com/education/smart-money-concepts/ict-dealing-range/); [ictkillzone daily bias](https://www.ictkillzone.com/ict-daily-bias)
- **Draw on liquidity.** Candidates are PDH/PDL, PWH/PWL, old daily swings and untouched gaps. One guide says name one draw on liquidity or skip the day. Bias "becomes unclear near equilibrium" — [forexmt4systems daily bias checklist](https://forexmt4systems.com/education/smart-money-concepts/ict-daily-bias/); [note.com hanamaru daily bias](https://note.com/hanamaru_fx01/n/n5a0ab7acfb01?hl=en)
- **JSONFX Daily Bias** (TradingView): scores HTF premium vs discount and checks which previous-day extreme is still unswept. It is one author's interpretation — [TradingView JSONFX Daily Bias](https://www.tradingview.com/script/Ek4r6nyT-JSONFX-Daily-Bias/)
- **Codable structure building blocks.** The `smartmoneyconcepts` library provides `bos_choch` (swing alternation and level-order rules), `previous_high_low(time_frame)` with broken flags, and `retracements` (% retracement of the current swing, where 50% = equilibrium) — [smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)

### Inferences
- **Suggested bias score**, computed on each new H1 bar using closed H4/H1 data. Long is allowed if score ≥ +2 and short if ≤ −2; otherwise no trade.
  1. **H4 structure (±1).** Track the last H4 fractal swing high/low (k = 2–3). The latest close-break above the last swing high gives +1 (bullish BOS/CHoCH); the latest close-break below the last swing low gives −1.
  2. **H1 structure (±1).** The same logic on H1, requiring agreement with H4 for full weight.
  3. **Premium/discount (±1).** Dealing range = the H4 swing low to swing high of the current leg (or the PDH–PDL range). EQ = (hi+lo)/2. Price below EQ gives +1 for longs (discount), above EQ gives −1 (premium). Inside ±5% of EQ counts 0.
  4. **Draw on liquidity (±1).** Take the nearest untaken level among PDH/PDL, PWH/PWL and H4 equal highs/lows. If the nearest unswept target is above (e.g. PDH not yet broken today and PDL already swept), +1; if below, −1.
  5. **Optional HTF FVG (±1).** Price is reacting from an unmitigated H1/H4 bullish FVG (traded into it and closed back above CE) gives +1; the mirror gives −1.
- **Tie this to the M15 trigger.**
  - Longs only after a sell-side sweep (PDL / Asian low / M15 low) while bias is long and price is in H4/H1 discount.
  - Shorts are the mirror.
  - This matches the "sweep in the direction opposite to the draw" logic from the guides.
- Skip days with high-impact US news inside the kill zone (CPI, NFP, FOMC). The Silver Bullet guides cite this, and gold is especially sensitive to it.

### Gaps
- There is no official/primary ICT algorithm for bias; the weights and thresholds above are a proposal, not a sourced standard.
- I could not read JSONFX's source (tradingview.com blocked), so its exact scoring is unknown.
