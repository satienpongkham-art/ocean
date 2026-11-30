# Open-Source Implementations of FVG + Liquidity Sweep (MQL5 / MQL4 / Pine / Python)

Research date: 2026-11-30. Method notes (so the report writer knows the evidence level):
- GitHub data (stars, created/pushed dates, detected licence) comes from the GitHub search API (`gh search repos`) run on 2026-11-30. "Pushed" = last commit push, which is a better maintenance signal than "updated" (updated also changes when someone stars a repo). READMEs were downloaded from raw.githubusercontent.com and read. **No code was compiled or backtested in this session**; the GitHub repo/issues APIs and GraphQL were blocked, so open-issue counts and per-file review are not available.
- **mql5.com and tradingview.com could not be fetched** (blocked by the session's network allowlist). MQL5 CodeBase / Articles / Market and TradingView facts below come from search-engine result titles and snippets only. Ratings, download counts and comment threads on mql5.com and TradingView boost counts could NOT be verified; they are listed as gaps.
- The Python `smartmoneyconcepts` package (v0.0.27) was downloaded from PyPI and its source (`smc.py`) was read directly.

---

## Q1. What MQL5 CodeBase entries exist for FVG / imbalance / liquidity sweep / SMC indicators or EAs? Which are free/open source, and what do ratings and comments say?

### Takeaway
The MQL5 CodeBase has many free FVG indicators (most published in 2026) and a handful of liquidity-sweep indicators and EAs, all downloadable as `.mq5` source. Ratings and comments could not be read because mql5.com was unreachable, and CodeBase code carries no standard open-source licence. Treat it as "source visible, licence unclear" unless the file header states a licence.

### Cited Findings
**FVG / imbalance indicators (CodeBase, free source):**
- "fair value gap/imbalance" indicator by reizamv, MT5, 2026-05-28. Detects unmitigated imbalances; source file `FairValueGap.mq5`. — [mql5.com/en/code/73418](https://www.mql5.com/en/code/73418)
- "Fair Value Gaps" by gepabene, MT5, 2026-11-02. Snippet says it works **on closed bars only (non-repainting)**, tracks each zone's state until mitigated, and **exposes buffers an EA can read via iCustom**. This is the most EA-friendly listing seen. — [mql5.com/en/code/79079](https://www.mql5.com/en/code/79079)
- "Fair Value Gaps (FVG) - unfilled imbalance zones with fill tracking and alerts" by Korejo123, MT5, 2026-10-18. Shows only unfilled gaps, tracks fill percentage, has alerts and EA buffers. — [mql5.com/en/code/78550](https://www.mql5.com/en/code/78550)
- "Fair Value Gap (FVG) Detector with Auto-Removal When Filled" by AdeniyiSaliuCharles, MT5, 2026-11-15. Two listings; inputs include minimum gap size and fill mode (touch / half / full). — [mql5.com/en/code/79570](https://www.mql5.com/en/code/79570), [mql5.com/en/code/79573](https://www.mql5.com/en/code/79573)
- "Fair Value Gap FVG MT5" by forexobroker, 2026-04-03. Minimum-size filter, fill tracking, alerts. — [mql5.com/en/code/71423](https://www.mql5.com/en/code/71423)
- "SMC Fair Value Gap (FVG) Auto-Detector" by KayruYuta, 2026-03-21. Described as lightweight and non-repainting. — [mql5.com/en/code/70854](https://www.mql5.com/en/code/70854)
- "Fair Value Gaps" by maximo, **MT4**, 2025-04-25. — [mql5.com/en/code/58677](https://www.mql5.com/en/code/58677)

**FVG EA (CodeBase):**
- "KSQ Fair Value Gap EA FVG with Regime Detection and Dual SL TP Mode" by Adiec7 (Christopher Adie), MT5, 2026-04-04. Source `KSQ_FVG_EA.mq5`. The listing itself says it is **not yet optimised for any pair**. — [mql5.com/en/code/71467](https://www.mql5.com/en/code/71467)

**Liquidity-sweep indicators / EAs (CodeBase):**
- "Liquidity Sweep H4 - M15 (Swing Highs and Lows)". An EA that finds swing points on H4 and watches M15 for sweeps; the page describes the source as free and easy to modify. **This is the closest CodeBase match to an HTF-liquidity / M15-execution design.** — [mql5.com/en/code/68951](https://www.mql5.com/en/code/68951)
- "Smart Liquidity Hunter v1.11", an indicator that flags sweeps of confirmed swing highs/lows. — [mql5.com/en/code/79546](https://www.mql5.com/en/code/79546)
- "Liquidity Sweep Detector Indicator", marks bullish/bearish sweeps of swing lows/highs, about 2,120 views per the snippet. — [mql5.com/it/code/76586](https://www.mql5.com/it/code/76586)
- "Session Sweep Reversal Detector" and "Dynamic Session Range Sweep Detector" (Asian/London range sweeps). — [mql5.com/en/code/76100](https://www.mql5.com/en/code/76100), [mql5.com/en/code/76305](https://www.mql5.com/en/code/76305)

**Paid Market products (for comparison only, not reusable source):**
- "Liquidity Sweep Alerts" (Market) — [mql5.com/en/market/product/178095](https://www.mql5.com/en/market/product/178095); "Sweep Hunter Pro" (Market) — [mql5.com/en/market/product/177937](https://www.mql5.com/en/market/product/177937). Prices were not visible in the snippets.
- FvgGold is listed free on the Market as well as on GitHub (MIT); see Q2. — [mql5.com/en/market/product/186778](https://www.mql5.com/en/market/product/186778)

**Licensing of CodeBase code:**
- The mql5.com Terms of Use grant MetaQuotes a licence to user-posted materials, and that licence survives after the user leaves the site. The terms do not grant third parties a standard open-source licence. — [MQL5 Code Base licences forum thread](https://www.mql5.com/en/forum/397774/page6) (search summary of the Terms of Use)
- Users have long asked which licence applies to CodeBase code, and the forum threads leave it unresolved. One suggestion is that authors state a licence (MIT, BSD, GPL…) in the source header. — [mql5.com/en/forum/397774/page4](https://www.mql5.com/en/forum/397774/page4), [page5](https://mql5.com/en/forum/397774/page5)
- The sister platform forge.mql5.io (git hosting) states that a project with no LICENSE file is treated as "all rights reserved". — [forge.mql5.io terms](https://forge.mql5.io/help/en/terms)

### Inferences
- For an XAUUSD M15 EA, the gepabene (79079) and Korejo123 (78550) indicators look like the best drop-in FVG building blocks, because they claim closed-bar logic and EA-readable buffers. The H4→M15 sweep EA (68951) is the best CodeBase reference for the sweep leg. All three still need code review and a licence check of the file header before any commercial use.
- Most FVG entries are 2026 uploads, so they have little community vetting. Their volume suggests many are LLM-assisted or beginner submissions.
- If a CodeBase file states no licence, the conservative reading is "personal use / study only". Rewrite the logic rather than copy it for anything distributed commercially.

### Gaps
- Star ratings, download counts and comment content for every CodeBase entry were not retrievable (mql5.com blocked). The report should not cite ratings.
- I could not confirm whether any CodeBase entry implements the full "sweep → FVG → retrace" chain. 68951 does sweeps only; the FVG entries do FVG only.

---

## Q2. What GitHub repositories implement FVG + liquidity sweep in MQL5/MQL4? (stars, last commit, licence, compiles/tests/backtests)

### Takeaway
GitHub has a few credible, permissively licensed MQL5 building blocks: xxvw/ICT_Library_MQ5 (MIT, actively maintained) and the rpanchyk FVG and liquidity-sweep indicators (MIT, small). There are also a few full EAs that combine sweep and FVG logic (rithsila, carlosrod723, bywinds, KVignesh122). Many high-star "XAUUSD SMC/ICT EA" repos created in late 2026 show signs of star inflation or marketing funnels, and at least one fits the malware-lure pattern. Licence detection and README claims often disagree.

### Cited Findings
All stats from GitHub search API, 2026-11-30 (★ = stars; "pushed" = last push).

**Libraries / building blocks (most reusable)**
- **xxvw/ICT_Library_MQ5**: ★111, created 2026-02-09, pushed 2026-10-13, **MIT**. MQL5 include library covering confirmed swings, BOS, CHoCH, OB, **FVG**, breaker blocks, **liquidity**, premium/discount, OTE, sessions, displacement, MSS, **IFVG**, BPR, previous day/week H/L, SMT divergence, Power of Three. The README says "Detection uses **closed candles and broker time**" and that rules are explicit and configurable (docs/ICT_RULES.md). It exports JSON snapshots readable from Python and other languages, and ships a sample trading EA plus a no-trade snapshot-export EA. API: `CSmcManager.Init/Update/GetSnapshot`. — [github.com/xxvw/ICT_Library_MQ5](https://github.com/xxvw/ICT_Library_MQ5)
- **rpanchyk/mt5-fvg-ind**: ★17, created 2024-10-25, pushed 2024-12-11, **MIT**. Single file `MQL5/Indicators/Fvg.mq5`; minimal README. — [github.com/rpanchyk/mt5-fvg-ind](https://github.com/rpanchyk/mt5-fvg-ind)
- **rpanchyk/mt5-liquidity-sweep-ind**: ★17, created 2024-06-02, pushed 2024-10-25, **MIT**. Single file `MQL5/Indicators/LiquiditySweep.mq5`. — [github.com/rpanchyk/mt5-liquidity-sweep-ind](https://github.com/rpanchyk/mt5-liquidity-sweep-ind)

**Full EAs closest to "sweep → FVG → entry"**
- **rithsila/MT5-EA-Sniper-Strategy**: ★34, created 2025-09-20, pushed 2025-09-29 (inactive about 14 months). README states the chain "**Liquidity Sweep → Break of Structure → Fair Value Gap → Order Block → ENTRY**", with M1/M15/H4/D1/W1 bias, 1% risk, 2:1 RR, trailing stop, partials, and chart drawing of sweeps and FVGs. README shows an MIT badge, but **GitHub detects no licence file**. README claims "100% Success Rate (All Test Suites Passed)" and "DEMO READY"; no backtest report is shown. — [github.com/rithsila/MT5-EA-Sniper-Strategy](https://github.com/rithsila/MT5-EA-Sniper-Strategy)
- **carlosrod723/MQL5-Trading-Bot**: ★86, created 2025-01-28, pushed 2025-11-19, **MIT**. MQL5 EA with **fractal-based liquidity sweeps** ("price drops below fractal low, then reverses up"), Fibonacci zones, order blocks, four SMC strategy variants (NFT/FT/SFT/CT), H4 context with M15 entries, and kill-zone filter. Also has an optional LSTM filter in Python via a CSV file bridge in `MQL5/Files/`. README makes many performance claims without published reports (e.g., "Liquidity Sweep Accuracy 75%", "Profit factor 1.2 → 1.5", "Zero Critical Bugs"). — [github.com/carlosrod723/MQL5-Trading-Bot](https://github.com/carlosrod723/MQL5-Trading-Bot)
- **bywinds/mt5_smc**: ★18, created 2026-10-23, pushed 2026-10-24, **Apache-2.0**, README in Chinese. Full EA with swing H/L, BOS/CHoCH, OB, FVG, **liquidity sweep**, and previous-period H/L, combined in a weighted score. Runs on new-bar trigger with `CopyRates` of 200 *completed* bars and an H4-aggregated BOS projected onto the current TF. SL/TP come from structure plus ATR buffer, with a broker min-stop check, spread filter, margin check and lot normalisation. Parameters are hard-coded variables, not inputs. — [github.com/bywinds/mt5_smc](https://github.com/bywinds/mt5_smc)
- **KVignesh122/MT5-SMC-trading-bot**: ★97, created 2025-09-22, pushed 2026-07-15, **Apache-2.0**. Single `EA_Script.mq5` with OB / FVG / BOS / AUTO modes, ATR-adaptive displacement and FVG sizing, London+NY session filter, ADX or Efficiency-Ratio regime filter, and an "equity bagging" basket close. **No explicit liquidity-sweep module.** README claims "60%+ to 300%+ RETURNS Yearly on XAUUSD" without a report. It includes a broker referral link and upsells a paid "HorizonEdge" product. — [github.com/KVignesh122/MT5-SMC-trading-bot](https://github.com/KVignesh122/MT5-SMC-trading-bot)
- **foeed/FvgGold-EA**: ★69, created 2026-07-20, pushed 2026-09-17, **MIT**; also free on MQL5 Market (product 186778). XAUUSD **M15** FVG EA. Each FVG gets a 0–100 quality score (gap size vs ATR, displacement body/range, H1 EMA50/200 alignment, freshness, premium/discount) plus a +20 order-block confluence bonus. Places a buy/sell limit at the FVG edge, SL beyond the opposite edge, fixed 1.5R TP, break-even at 0.5×ATR, London/NY killzones, $5 daily loss limit, 0.01 fixed lot. **No sweep logic.** README backtest: XAUUSD.m M15, $10k, 0.01 lot: Jan–Jul 2026 +48.7%, 45.3% win rate, 64 trades; Apr–Jul 2026 +5.2%, 40%, 35 trades. — [github.com/foeed/FvgGold-EA](https://github.com/foeed/FvgGold-EA)
- **llihcchill/ICT-Imbalance-Expert-Advisor**: ★24, created 2023-02-16, pushed 2023-04-08, **no licence (all rights reserved)**. Counts M5 imbalances in the 12 bars before London (08:00 GMT) and NY (13:00 GMT) to set a bias, then places a limit at an M1 imbalance. — [github.com/llihcchill/ICT-Imbalance-Expert-Advisor](https://github.com/llihcchill/ICT-Imbalance-Expert-Advisor)

**Other MQL5 SMC/ICT repos found (lower confidence / less relevant)**
- NadirAliOfficial/STAR-EA-v11.20: ★56, pushed 2026-09-21, licence "other" (non-standard; check before reuse). ICT EA with OB, FVG, OTE and 12-scenario classification. — [github.com/NadirAliOfficial/STAR-EA-v11.20](https://github.com/NadirAliOfficial/STAR-EA-v11.20)
- BAKOME-Hub/BAKOMEGoldScalper: ★46, created 2026-05-12, pushed 2026-05-19, MIT. XAUUSD ICT (FVG, OB, Silver Bullet). — [github.com/BAKOME-Hub/BAKOMEGoldScalper](https://github.com/BAKOME-Hub/BAKOMEGoldScalper)
- MrOwl1011/Smc_ZOB_CISD: ★41, pushed 2026-10-12, licence "other". OB + CISD, multi-TF. — [github.com/MrOwl1011/Smc_ZOB_CISD](https://github.com/MrOwl1011/Smc_ZOB_CISD)
- SiyabongaDlamini/SmartMoney.MQ5: ★17, single push 2026-05-11, Apache-2.0. — [github.com/SiyabongaDlamini/SmartMoney.MQ5](https://github.com/SiyabongaDlamini/SmartMoney.MQ5)
- MunchonGithub/thragg-ea: ★4, 2026-06-12, Apache-2.0. SMC, BOS, CHoCH, FVG, liquidity sweeps. — [github.com/MunchonGithub/thragg-ea](https://github.com/MunchonGithub/thragg-ea)
- MuhammadHassanC/MT5-SMC-EA: ★7, pushed 2026-11-01, MIT. — [github.com/MuhammadHassanC/MT5-SMC-EA](https://github.com/MuhammadHassanC/MT5-SMC-EA)
- Jotanune/PropGuardian: ★7, 2026-03-31, no licence. "SMC Liquidity Sweeps" prop-firm bot. — [github.com/Jotanune/PropGuardian](https://github.com/Jotanune/PropGuardian)
- hungnguyentien/MT5-EA-SMC-FVG: ★1, no licence. — [github.com/hungnguyentien/MT5-EA-SMC-FVG](https://github.com/hungnguyentien/MT5-EA-SMC-FVG)
- allanninal/smc-zones: ★1, 2026-10-21, licence "other". MT4/MT5 OB/FVG/BOS indicator. — [github.com/allanninal/smc-zones](https://github.com/allanninal/smc-zones)
- algoforex7-ui/fvg-order-blocks-mql5: ★0, 2026-10-05. Described as an "MQL5 conversion of the Pine Script indicator" (a possible licence issue if the Pine source was CC BY-NC-SA). — [github.com/algoforex7-ui/fvg-order-blocks-mql5](https://github.com/algoforex7-ui/fvg-order-blocks-mql5)
- **MQL4**: the MQL4 space is nearly empty. Examples: seifrached/pro_fvg_detector (★0, 2025-04-16, licence "other") — [github.com/seifrached/pro_fvg_detector](https://github.com/seifrached/pro_fvg_detector); laohuangsk8 MT4 port of an SMC/FVG Pine script (★0) — [github.com/laohuangsk8/SMC-OB-FVG-Reversal-UT-Bot-Hull-Suite-MT4-version](https://github.com/laohuangsk8/SMC-OB-FVG-Reversal-UT-Bot-Hull-Suite-MT4-version). The GitHub searches "fair value gap mql5", "fvg mql5", "smart money concepts mql5" (without a language qualifier) returned zero results.

**Suspicious high-star repos (see Q6)**
- yanstd888/institutional-smc-scalper-mt5: ★91 but created **and** last pushed 2026-10-25 (one day of activity). README badge "Verified Backtest 100% Real Ticks (PF 1.42)". — [github.com/yanstd888/institutional-smc-scalper-mt5](https://github.com/yanstd888/institutional-smc-scalper-mt5)
- ajayprabhuraj/institutional-orderflow-mt5: ★131, repo language **HTML** (not MQL5), no licence detected. README is marketing prose ("behavioral mapping engine") with a "Download" button that links to a github.io page rather than to source files. — [github.com/ajayprabhuraj/institutional-orderflow-mt5](https://github.com/ajayprabhuraj/institutional-orderflow-mt5)

### Inferences
- Recommended reuse order for an MQL5 XAUUSD M15 sweep→FVG→retrace EA:
  1. xxvw/ICT_Library_MQ5 (MIT; closed-candle detection; has FVG, IFVG and liquidity; actively maintained) as the detection layer;
  2. rpanchyk FVG + LiquiditySweep indicators (MIT; tiny; easy to audit) as a minimal alternative;
  3. FvgGold (MIT; already XAUUSD M15; limit-order-at-FVG-edge execution and session/risk scaffolding) as the execution and risk template, with a sweep precondition added;
  4. rithsila or bywinds as design references for chaining sweep → BOS → FVG (rithsila has no confirmed licence file, so copy ideas, not code; bywinds is Apache-2.0, which requires keeping the NOTICE/attribution).
- **FvgGold's backtest numbers look internally inconsistent (my calculation, unverified).** At 0.01 lot on XAUUSD (normally 1 oz, so about $1 per $1 move), +$4,874 over 64 trades is about $76 per trade. With a 45.3% win rate and 1.5R target, expectancy is about 0.13R, which implies an average risk of about $570 price move per trade. That is implausible for M15 FVG stops and conflicts with the $5 daily loss limit default. Either the contract size, the lot or the figures differ from what the README states. Re-run it yourself before relying on it.
- Fractal-based sweep detection (carlosrod723) has a built-in confirmation lag: MT5 fractals need 2 bars on each side. Using the current-bar fractal value would repaint, so verify that the code reads shifted bars.
- Apache-2.0 and MIT both allow commercial use and modification with attribution (Apache also requires keeping the NOTICE and stating changes). Repos with no licence, or "other", should not be copied into a commercial EA.

### Gaps
- No repo was compiled in MetaEditor in this session. Compile status, warnings and open issues are unknown (GitHub repo API blocked).
- No repo publishes an MT5 Strategy Tester HTML report with real-tick modelling that I could verify; all performance numbers are README claims.
- I could not verify whether xxvw's "sample trading EA" implements a sweep→FVG entry or only a generic demo.

---

## Q3. Popular TradingView open-source Pine scripts: licence terms and whether the logic can legally be ported

### Takeaway
The canonical scripts are LuxAlgo's Smart Money Concepts, Liquidity Sweeps and Fair Value Gap. LuxAlgo states its published indicators are CC BY-NC-SA 4.0, which means a line-by-line port into a *sold* EA is not permitted, though personal-account trading is allowed. TradingView's "open-source" label means visible code governed by House Rules, not a free licence. Re-implementing the *concept* from scratch (FVG = 3-candle gap; sweep = wick beyond a swing then close back inside) avoids copying expression. Verify with a lawyer before selling.

### Cited Findings
- Smart Money Concepts [LuxAlgo] is published as an open-source script on TradingView. — [tradingview.com/script/CnB3fSph-Smart-Money-Concepts-LUX](https://www.tradingview.com/script/CnB3fSph-Smart-Money-Concepts-LUX/)
- Liquidity Sweeps [LuxAlgo], open-source; the page says reuse of the code in publications is governed by TradingView House Rules. — [in.tradingview.com/script/JRqryeJ5-Liquidity-Sweeps-LuxAlgo](https://in.tradingview.com/script/JRqryeJ5-Liquidity-Sweeps-LuxAlgo)
- Pure Price Action Liquidity Sweeps [LuxAlgo] — [in.tradingview.com/script/WYB2cYmM](https://in.tradingview.com/script/WYB2cYmM-Pure-Price-Action-Liquidity-Sweeps-LuxAlgo); Smart Money Concepts Liquidity Voids [LuxAlgo] — [in.tradingview.com/script/OIZbfpdW](https://in.tradingview.com/script/OIZbfpdW-Smart-Money-Concepts-Liquidity-Voids-LuxAlgo)
- LuxAlgo's licence page states that all indicators published by LuxAlgo are licensed **CC BY-NC-SA 4.0**. Using them to trade your own account is *not* commercial use; selling them or building them into a paid product *is*. The page (labelled "The Library License, v1.0 — August 2026") also says that indicator/strategy source code carries its own terms stated wherever the code appears, so check each script's header. — [luxalgo.com/library/license](https://www.luxalgo.com/library/license/)
- Derivative scripts state they are "extended and modified under the terms of the CC BY-NC-SA 4.0 license". For example, ZB SMC Tools says its FVG and market-structure logic is based on the original open-source LuxAlgo scripts and is licensed CC BY-NC-SA 4.0. — [tradingview.com/script/OAWSfFBt-ZB-SMC-Tools](https://www.tradingview.com/script/OAWSfFBt-ZB-SMC-Tools/)
- Community scripts combining the two concepts: "Liquidity Sweep + FVG Entry Model" — [tradingview.com/script/JxAJX42J](https://www.tradingview.com/script/JxAJX42J-Liquidity-Sweep-FVG-Entry-Model); "Shamji's Liquidity Sweep FVG Follow-up Filters" — [in.tradingview.com/script/siKIGCKh](https://in.tradingview.com/script/siKIGCKh-Shamji-s-Liquidity-Sweep-FVG-Follow-up-Filters); "Liquidity Sweep Signals" — [in.tradingview.com/script/loNFaWST](https://in.tradingview.com/script/loNFaWST-Liquidity-Sweep-Signals/). Their licences were not visible in the snippets.
- Pine collections on GitHub with explicit licences: Ahmed-GoCode/Quant-Edge-Indicators (★84, **MPL-2.0**, 16 Pine v6 strategies) — [github.com/Ahmed-GoCode/Quant-Edge-Indicators](https://github.com/Ahmed-GoCode/Quant-Edge-Indicators); JustExecution/HTF_indicator (★153, **GPL-3.0**, multi-TF ICT/SMC) — [github.com/JustExecution/HTF_indicator](https://github.com/JustExecution/HTF_indicator); TradingSignalBot/tradingview-strategies (★38, **MIT**, includes London breakout etc.) — [github.com/TradingSignalBot/tradingview-strategies](https://github.com/TradingSignalBot/tradingview-strategies); kxngHADES/SMC-Marking (★53, licence "other") — [github.com/kxngHADES/SMC-Marking](https://github.com/kxngHADES/SMC-Marking)

### Inferences
- CC BY-NC-SA 4.0: a translated MQL5 port of LuxAlgo code is a derivative work. It must stay non-commercial, carry attribution, and be shared under the same licence. Using a port privately on your own account appears permitted under LuxAlgo's own wording.
- MPL-2.0 (e.g., Quant-Edge) is file-level copyleft: you can use it commercially, but modified MPL files must stay open. GPL-3.0 (HTF_indicator) would force the whole distributed EA to be GPL. MIT is unrestricted with attribution.
- Safest path for a commercial XAUUSD EA: implement FVG and sweep definitions from first principles (or from MIT code such as xxvw / rpanchyk / smartmoneyconcepts), and use Pine scripts only as visual references for validation. This is not legal advice.
- Repainting in Pine SMC scripts typically comes from pivot-based swings (`ta.pivothigh(len, len)` confirms `len` bars late but is drawn back at the pivot bar) and from intrabar (non-`barstate.isconfirmed`) evaluation. A port must lag swing confirmation accordingly.

### Gaps
- Could not open any TradingView page (blocked), so I could not read the exact licence header lines, boost/like counts or publish dates of LuxAlgo's SMC, FVG or Liquidity Sweeps scripts. From prior knowledge (unverified this session), LuxAlgo SMC's header reads "This work is licensed under a Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)". Confirm this on the page.
- TradingView House Rules text on code reuse was not retrieved.

---

## Q4. Python libraries (e.g., smartmoneyconcepts) for fvg(), swing_highs_lows(), liquidity(): usable for prototyping and backtesting with MT5 data?

### Takeaway
`smartmoneyconcepts` (joshyattridge/smart-money-concepts, ★2,287, MIT, PyPI v0.0.27 released 2026-04-03) is the de-facto Python SMC library and provides `fvg()`, `swing_highs_lows()`, `bos_choch()`, `ob()`, `liquidity()`, `previous_high_low()` and `sessions()`. It is good for prototyping, but **its outputs contain look-ahead by design** (centred swing windows, FVG labelled on the middle candle, future-scanned mitigation and sweep indices). Any backtest must re-lag signals or it will be badly over-optimistic.

### Cited Findings
- Repo: ★2,287, created 2023-09-21, last push 2026-04-03, **MIT** licence. — [github.com/joshyattridge/smart-money-concepts](https://github.com/joshyattridge/smart-money-concepts)
- PyPI `smartmoneyconcepts`: latest 0.0.27 uploaded 2026-04-03 (previous 0.0.26 on 2025-03-03, 0.0.24 on 2024-05-25). Dependencies: `pandas>=2.0.2`, `numpy>=1.24.3`, `numba>=0.58.1`. Expects a DataFrame with lowercase `open, high, low, close` (+`volume`). — [pypi.org/project/smartmoneyconcepts](https://pypi.org/project/smartmoneyconcepts/)
- API per README: `smc.fvg(ohlc, join_consecutive=False)` → FVG (±1), Top, Bottom, MitigatedIndex; `smc.swing_highs_lows(ohlc, swing_length=50)`; `smc.bos_choch(ohlc, swing_highs_lows, close_break=True)`; `smc.ob(...)`; `smc.liquidity(ohlc, swing_highs_lows, range_percent=0.01)` → Liquidity (±1), Level, End, **Swept** (index of the sweeping candle); `smc.previous_high_low(ohlc, time_frame="1D")`; `smc.sessions(...)` including London/NY kill zones. — [README](https://github.com/joshyattridge/smart-money-concepts)
- **Look-ahead in source (smc.py v0.0.27, read directly):**
  - `fvg()` tests `high.shift(1) < low.shift(-1)`, so the FVG is stamped on candle *i* using candle *i+1*'s low. It is only knowable at the close of *i+1*. `MitigatedIndex` is found by scanning all future bars from *i+2*. — [smc.py](https://github.com/joshyattridge/smart-money-concepts/blob/master/smartmoneyconcepts/smc.py)
  - `swing_highs_lows()` doubles `swing_length` and compares each high to `high.shift(-(swing_length//2)).rolling(swing_length).max()`. That is a centred window using `swing_length` *future* bars (50 by default), and a post-processing loop then removes consecutive same-type swings using later swings. — [smc.py](https://github.com/joshyattridge/smart-money-concepts/blob/master/smartmoneyconcepts/smc.py)
  - `liquidity()` groups equal highs/lows within `range_percent` and computes `Swept` as the first future candle whose high/low exceeds the range. — [smc.py](https://github.com/joshyattridge/smart-money-concepts/blob/master/smartmoneyconcepts/smc.py)
- Other Python projects:
  - zakariab0/ozo: ★14, pushed 2025-01-03, no licence; ICT library. — [github.com/zakariab0/ozo](https://github.com/zakariab0/ozo)
  - NadirAliOfficial/trading-scanner: ★18, pushed 2026-09-21, licence "other"; MT5 scanner with BOS/FVG/**liquidity sweep** detection, setup scoring, Telegram, Streamlit. — [github.com/NadirAliOfficial/trading-scanner](https://github.com/NadirAliOfficial/trading-scanner)
  - s583381747/nq-quant: ★15, pushed 2026-04-10, no licence; NQ futures "ICT chain strategy: liquidity sweep + FVG". — [github.com/s583381747/nq-quant](https://github.com/s583381747/nq-quant)
  - lordgaruda/XAU-60: ★65, pushed 2026-03-25, MIT; "WIP Smart Money Concepts Scalping Algo Trading on MetaQuotes5 Python lib" (XAU). — [github.com/lordgaruda/XAU-60](https://github.com/lordgaruda/XAU-60)
  - jblanked/PyMT5: ★17, pushed 2026-05-16, no licence; replicates MQL5 experience with the MetaTrader5 module, including FVG. — [github.com/jblanked/PyMT5](https://github.com/jblanked/PyMT5)
  - Prasad1612/smart-money-concept: ★69, single push 2025-09-19, no licence. — [github.com/Prasad1612/smart-money-concept](https://github.com/Prasad1612/smart-money-concept)
  - osasuyiuhunmwagho/SMC-algorithm: ★3, MIT; ES/NQ intraday liquidity-sweep SMC. — [github.com/osasuyiuhunmwagho/SMC-algorithm](https://github.com/osasuyiuhunmwagho/SMC-algorithm)
  - ZiadFrancis/BreakOutLiquiditySweep: ★45, notebook, no licence. — [github.com/ZiadFrancis/BreakOutLiquiditySweep](https://github.com/ZiadFrancis/BreakOutLiquiditySweep)

### Inferences
- Workable prototype pipeline (from general knowledge of the MetaTrader5 Python package, not verified this session): `mt5.copy_rates_range("XAUUSD", mt5.TIMEFRAME_M15, ...)` → `pd.DataFrame`, rename `tick_volume`→`volume`, then call `smc.*`. Before simulating entries, shift each signal to when it becomes known: FVG at index+1; swings at index+swing_length; ignore `Swept` / `MitigatedIndex` as features. Alternatively, recompute indicators in a rolling, causal loop (slow but honest).
- A good cross-validation tactic: run xxvw's MQL5 snapshot-export EA in MT5 and compare its JSON FVG/liquidity records against causally lagged `smc` output in Python. This catches definition mismatches before porting.
- The MIT licence makes `smc` logic safe to re-implement in a commercial MQL5 EA (keep the copyright notice if copying code).

### Gaps
- Monthly download stats (pypistats) were blocked; the repo badge links to pepy.tech but the number wasn't retrieved.
- Open GitHub issues about look-ahead bias could not be queried (issue search blocked), so I can't say whether the maintainer acknowledges it. The look-ahead finding above comes from reading the code directly.
- The MetaTrader5 Python package details (Windows-only terminal requirement, current version) were not verified this session.

---

## Q5. MQL5 articles that walk through building FVG or SMC EAs with full source code

### Takeaway
Several official MQL5 articles ship full `.mq5` source for FVG detection and FVG-based EAs (articles 14261, 18669, 22264, 23539), SMC EAs (16340, 22078 "Part 48"), and liquidity-sweep tools (18379; "Part 46: Liquidity Sweep on BoS"). Together they are the most transparent, educational starting point, though none was confirmed to implement the exact sweep→FVG→retrace chain.

### Cited Findings
- "Learn how to trade the Fair Value Gap (FVG)/Imbalances step-by-step: A Smart Money concept approach", a step-by-step FVG EA tutorial. — [mql5.com/en/articles/14261](https://www.mql5.com/en/articles/14261)
- "Mastering Fair Value Gaps: Formation, Logic, and Automated Trading with Breakers and Market Structure Shifts" ships an FVG indicator and a combined FVG + MSS EA (file table in the article). — [mql5.com/en/articles/18669](https://www.mql5.com/en/articles/18669)
- "Building an Object-Oriented FVG Scanner in MQL5" uses a `CFVGScanner` class; the attached `EA_FVG_Scanner.mq5` is described as complete source with a CPU-optimisation loop. — [mql5.com/en/articles/22264](https://www.mql5.com/en/articles/22264)
- "Building a Modular Fair Value Gap (FVG) Detection Engine in MQL5": a reusable include file, a diagnostic indicator, and an `EA_FVG.mq5` that places market retest orders on a **strict new-bar gate** (i.e., closed-bar logic). — [mql5.com/en/articles/23539](https://www.mql5.com/en/articles/23539)
- "Elevate Your Trading With Smart Money Concepts (SMC): OB, BOS, and FVG" — [mql5.com/en/articles/16340](https://www.mql5.com/en/articles/16340)
- "Automating Trading Strategies in MQL5 (Part 48): Order Blocks, Inducement, Break of Structure" detects OBs after consolidation breakouts, confirms them with an FVG inside the impulse leg, and includes a trade engine with risk-based lot sizing. — [mql5.com/en/articles/22078](https://www.mql5.com/en/articles/22078)
- The same series has "Part 46: Liquidity Sweep on Break of Structure (BoS)" and "Part 45: Inverse Fair Value Gap (IFVG)" (tracks FVGs as normal / mitigated / inverted). Titles only were confirmed via the search listing; direct URLs not retrieved. — [MQL5 best EA articles listing p.3](https://www.mql5.com/en/articles/mt5/examples_experts/best/page3)
- "Price Action Analysis Toolkit Development (Part 27): Liquidity Sweep With MA Filter Tool" — [mql5.com/en/articles/18379](https://www.mql5.com/en/articles/18379)
- Blog posts (not peer-edited articles): "Creating a Fair Value Gap (FVG)/Imbalances EA step-by-step" (July 2024) provides `FVG_SMC_EA.ex5` (compiled only per snippet) — [mql5.com/en/blogs/post/758559](https://www.mql5.com/en/blogs/post/758559); "Gold SMC Setup on MT5: Liquidity Sweep, CHoCH, Order Block and FVG with 4 Free Indicators" (2026-11-20) — [mql5.com/en/blogs/post/781446](https://www.mql5.com/en/blogs/post/781446); "Order blocks, fair value gaps and liquidity on one chart" (2026-11-27) — [mql5.com/en/blogs/post/782327](https://www.mql5.com/en/blogs/post/782327)
- Third-party: ForexAlgo-Trader's "FVG SMC MQL5 EA" claims to be free, but the source is gated behind a Telegram channel. — [forexalgo-trader.com](https://forexalgo-trader.com/resources/13-fair-value-gap-fvg-smart-money-concept-smc-mql5-expert-advisor-ea)

### Inferences
- Best combination for the target EA: article 23539 (modular FVG engine with new-bar gating) plus "Part 46" (sweep on BoS) plus the 22078 trade engine (risk-based lots). This covers each leg of sweep → FVG → retrace with officially published code.
- Code attached to MQL5 articles is published under MetaQuotes' site terms. Generally it is used freely for learning, but no explicit OSS licence was confirmed (see the Q1 licensing gap).

### Gaps
- Could not open the articles (mql5.com blocked) to confirm attachment file lists, authors, publication dates or whether code compiles on current MT5 builds.
- URLs for Part 45 and Part 46 were not found.

---

## Q6. Red flags: repainting, look-ahead bias, paid "ICT EA" products with fake results

### Takeaway
The main technical risks are (1) swing/pivot-based liquidity levels and FVGs that are only confirmed N bars later but are drawn or flagged at the origin bar (repainting / look-ahead, present in `smartmoneyconcepts` and typical of Pine pivots), and (2) unverifiable README performance claims. On GitHub there is a real 2026 trend of star-inflated, malware-lure "trading bot" repos, and several XAUUSD SMC repos show matching warning signs.

### Cited Findings
- `smartmoneyconcepts` look-ahead: FVG stamped using the next candle, centred swing window using future bars, sweep and mitigation indices from future scans (see Q4). — [smc.py](https://github.com/joshyattridge/smart-money-concepts/blob/master/smartmoneyconcepts/smc.py)
- Closed-bar designs are explicitly marketed as the fix: xxvw library ("Detection uses closed candles") — [github.com/xxvw/ICT_Library_MQ5](https://github.com/xxvw/ICT_Library_MQ5); gepabene CodeBase FVG ("closed bars only, no repaint") — [mql5.com/en/code/79079](https://www.mql5.com/en/code/79079); article 23539 ("strict new-bar gate") — [mql5.com/en/articles/23539](https://www.mql5.com/en/articles/23539); bywinds EA (`CopyRates` of 200 completed bars) — [github.com/bywinds/mt5_smc](https://github.com/bywinds/mt5_smc)
- GitHub malware and fake-popularity campaigns in 2026:
  - Check Point (June 2026) reported attackers inflating GitHub stars, forks and reviews, plus YouTube tutorials, to push crypto-stealing malware disguised as trading tools. — [Help Net Security, 2026-06-19](https://www.helpnetsecurity.com/2026/06/19/fake-github-stars-crypto-stealing-malware/)
  - The FakeGit campaign (SmartLoader/StealC) grew to about 17,610 malicious repos by October 2026. — [BleepingComputer](https://bleepingcomputer.com/news/security/fakegit-malware-campaign-returns-with-17-610-malicious-github-repos); it also reportedly tricked AI agents into recommending malicious repos. — [Help Net Security, 2026-07-21](https://www.helpnetsecurity.com/2026/07/21/github-repos-malware-campaign-fakegit-ai-agents/)
  - Fake Solana and Polymarket trading-bot repos used sock-puppet accounts to inflate stars and forks. — [Cointelegraph](https://cointelegraph.com/news/solana-trading-bot-github-malware-scam), [DEV Community](https://dev.to/abrownfox001/why-almost-every-polymarket-trading-bot-on-github-is-malicious-28o7)
  - No MT5/EA-specific malware report was found.
- Repos in this space with warning signs (observations, not proof of malice):
  - ajayprabhuraj/institutional-orderflow-mt5: ★131, language HTML, no licence; README is hype prose with a download button to a github.io page instead of `.mq5` source. This matches the lure pattern above. — [github.com/ajayprabhuraj/institutional-orderflow-mt5](https://github.com/ajayprabhuraj/institutional-orderflow-mt5)
  - yanstd888/institutional-smc-scalper-mt5: ★91 within about 5 weeks of a single-day creation/push (2026-10-25), with a "Verified Backtest" badge. — [github.com/yanstd888/institutional-smc-scalper-mt5](https://github.com/yanstd888/institutional-smc-scalper-mt5)
  - GifariKemal/xaubot-ai (★126) and 0xagarg/xau-ai-trading-bot (★62) have word-for-word identical descriptions ("AI-powered XAUUSD (Gold) trading bot with XGBoost ML, Smart Money Concepts (SMC), and HMM…"), suggesting cloning or star farming. — [github.com/GifariKemal/xaubot-ai](https://github.com/GifariKemal/xaubot-ai), [github.com/0xagarg/xau-ai-trading-bot](https://github.com/0xagarg/xau-ai-trading-bot)
  - Opselon/NexusTradingForexBot: ★149, created 2026-07-29, "Enterprise-grade, high-frequency… XAUUSD… PyTorch". — [github.com/Opselon/NexusTradingForexBot](https://github.com/Opselon/NexusTradingForexBot)
  - aureusalgo/fvg-ea-website (HTML marketing site for an "HTF-LTF FVG Pro … Liquidity Sweep" EA) and alyashzwanx "MMxFVG EA FREE TRIAL" are product funnels, not source code. — [github.com/aureusalgo/fvg-ea-website](https://github.com/aureusalgo/fvg-ea-website), [github.com/alyashzwanx/MMxFVG-MT5-FVG-EA-FREE-TRIAL-](https://github.com/alyashzwanx/MMxFVG-MT5-FVG-EA-FREE-TRIAL-)
- Unverified performance marketing inside otherwise legitimate open-source repos: KVignesh122 ("60%+ to 300%+ RETURNS Yearly on XAUUSD", referral link, paid upsell) — [link](https://github.com/KVignesh122/MT5-SMC-trading-bot); carlosrod723 ("Liquidity Sweep Accuracy 75%", "Zero Critical Bugs") — [link](https://github.com/carlosrod723/MQL5-Trading-Bot); rithsila ("100% Success Rate") — [link](https://github.com/rithsila/MT5-EA-Sniper-Strategy); FvgGold (backtest figures that look internally inconsistent, see Q2) — [link](https://github.com/foeed/FvgGold-EA); hungnguyentien ("expected return of 10.8% per year") — [link](https://github.com/hungnguyentien/MT5-EA-SMC-FVG).
- Licence mismatches: rithsila shows an MIT badge but GitHub detects no licence file — [link](https://github.com/rithsila/MT5-EA-Sniper-Strategy); algoforex7-ui is a self-described "MQL5 conversion of the Pine Script indicator" with no licence, a potential CC BY-NC-SA violation if the source was LuxAlgo — [link](https://github.com/algoforex7-ui/fvg-order-blocks-mql5).

### Inferences
- Practical vetting checklist for any candidate: (a) the repo contains actual `.mq5`/`.mqh` source (language MQL5, not HTML) and no `.ex5`/`.exe`/zip-only downloads; (b) it has a LICENSE file whose detected SPDX ID matches the README; (c) its commit history spans more than a few days; (d) signals are computed on `shift>=1` closed bars, and swing/fractal confirmation delay is respected; (e) any performance claim comes with a real-tick MT5 tester report and spread/commission settings; (f) it makes no external DLL/WebRequest calls you don't understand.
- For XAUUSD M15, also check spread handling (gold spreads widen sharply at rollover and news). FvgGold's fixed `FVGBuffer=3.0` price units and KVignesh122's `MaxSpreadPoints` show the kind of parameters that need broker-specific recalibration.
- Paid "ICT EA" Market products could not be audited here (mql5.com blocked). Treat Market screenshots and "verified" badges as marketing unless a live MQL5 Signal with long history is linked.

### Gaps
- No MT5-specific malware incident report was found; the GitHub risk is inferred from general 2026 campaigns plus repo-level warning signs.
- Could not inspect MQL5 Market reviews or Signals for paid ICT/SMC EAs.
- I did not download or execute code from the suspicious repos and did not confirm any malicious payload.
