# Evidence and Criticism: ICT / Smart Money Concepts (FVG retracements, liquidity sweeps) on Gold and FX Intraday

> **Method note for the report writer:** In this session WebFetch could not reach outside hosts (papers.ssrn.com, nordman-algorithms.com and statoasis.com all failed DNS resolution under the network policy). Every finding below therefore comes from search-engine result summaries and snippets of the cited pages, **not from reading the full pages**. Numbers marked as coming from blogs or vendors are as reported in those snippets. Before quoting a number as definitive, check it against the primary page. Today's date is 2026-11-30. Most evidence found is from 2025–2026. The academic microstructure and technical-analysis papers are older (2003–2011) and are flagged as such.

## 1. Systematic backtests of FVG fill/retrace behaviour and of FVG/sweep entries (gold and FX)

### Takeaway
"Fill rate" figures (often quoted as 70–99%) say almost nothing on their own. Tests that use a random-level control find that real FVGs get revisited about as often as random levels at the same distance. The largest cost-aware test of mechanical FVG-retrace, order-block and sweep entries in FX (about 995k trades) found every setup lost money, with win rates of roughly 26–29% at 2–3R targets, slightly *worse* than random entries. Gold-specific tests that include costs cluster around breakeven to negative, and tight stops are destroyed by spread.

### Cited Findings
**Fill-rate studies (what "FVGs get filled" actually means)**
- **Definitions drive the fill rate.** On a 5-minute SPY test, about 73% of gaps were touched at the midpoint within an hour, but only about 67% were traded through to the far edge. Requiring a full fill instead of a touch cut the rate by about 13.6 percentage points. — [Quantified Strategies (Substack)](https://quantifiedstrategies.substack.com/p/fair-value-trading-strategies) (search summary; methodology not fully seen)
- **Daily S&P 500 (26 years):** bullish FVGs filled about 69% of the time within 20 trading days. A random-zone control *also* filled 69%, and the author concluded there was "nothing there." — [TraderMarkus](https://tradermarkus.com/fair-value-gap/)
- **Futures, 38,114 FVG returns (ES, NQ, 6E [EUR/USD futures], 6A [AUD/USD futures], about 3 years, each gap matched against 10 random levels):** price came back to 73.0% of real gaps vs 72.9% of random levels at the same distance. After a return, price held at real gaps slightly better than at random levels for 5–15 minutes (+3.7 percentage points at 5 minutes, +2.5 at 15 minutes), and that edge was gone after the window. **Caveat:** the publisher, Nordman Algorithms, sells an FVG indicator, the test used that indicator's default settings, and there is no independent replication. — [Nordman Algorithms](https://www.nordman-algorithms.com/blog/do-fair-value-gaps-work/)
- **USD/JPY, 2 years:** fill rates of 96–99% were reported, but the author argued the statistic is nearly meaningless. A bullish FVG's upper edge is candle 3's low, so a "fill" is just any later candle trading back to that low, which is close to tautological. — [Formiq](https://formiq.jp/blog/fair-value-gap-settings)
- **Other quoted fill rates vary widely:** 82.5% touched / 60% fully closed within 20 sessions (500 gaps; size and timing buckets ranged from about 39% to 79%), and 48.7% full closure in another "large-sample" summary. Many sites cite 70–75% fill rates or 40–60% win rates with no stated methodology. — [Quantzee](https://quantzee.com/fvg-trading-fair-value-gap-fill-rate-guide/); [LiquidityScan](https://liquidityscan.io/blog/fvg-fill-probability-what-backtests-reveal-about-win-rates) (both commercial or educational sites, weak evidence)

**Entry-level backtests (FX, includes costs)**
- **995,550 trades, FX, measured spreads, targets fixed at 2–3× stop, six "70–80% win rate" SMC setups:** net about −2.1 million pips in total, or about −2.13 pips per trade. The FVG-retracement logic had 161,978 trades with a **25.9% win rate** (about −2.44 pips per trade). Of 310 configurations with at least 80 trades, **none** had a win rate above 50% (best 47.5%). On an 80,989-trade subset, the setup won 28.8% of the time vs **31.9% for random entries with the same exits**. Widening stops on H1 and assuming the tightest possible spread improved results, but they stayed negative. The site said the 70–80% win-rate claims could not be reproduced under mechanical definitions. **Caveats:** the host is a broker-comparison site, only summary tables were visible, and the article is about 4 months old (roughly August 2026). — [FXBroker-Compass](https://www.fxbroker-compass.com/en/blog/fx-order-block-fvg-liquidity-sweep-verification)
- On the same study's XAUUSD subset, win rates looked much higher when a take-profit could be hit on the fill bar itself. The author treats this as a bar-handling artifact, not an edge, which is an important warning about intrabar ambiguity in gold backtests. — [FXBroker-Compass (via search summary)](https://www.fxbroker-compass.com/en/blog/fx-order-block-fvg-liquidity-sweep-verification)

**Equity ETFs (no gold/FX, but the most transparent multi-concept test found)**
- **StatOasis:** ICT's four core entries (order blocks, FVGs, liquidity sweeps, OTE) were coded as mechanical rules and run in 648 backtests on SPY, QQQ, DIA and IWM, against three textbook entries, a coin flip and buy-and-hold. FVG was the only family that "held up," and only on 2 of 4 tests. The other families fell short on at least 2. Order blocks beat the coin flip in 81.5% of variants, but the SPY order-block edge was below statistical significance. The search snippets showed a 1,122-trade FVG row and only a **9-trade liquidity-sweep row**, so the sweep sample was too small to conclude anything. — [StatOasis](https://statoasis.com/overfit/research/ict-backtest-what-survives) (fragments only; full table not seen)

**Gold-specific (XAUUSD) tests**
- **Textbook FVG on 5-minute gold, 2021–2026, 66,676 trades:** −0.01R per trade before costs and **−0.22R after costs**. — reported in search summary for [PuraVidaEdge "Fair Value Gaps Backtested Honestly (2026)"](https://puravidaedge.com/blog/fair-value-gaps-backtested-honestly) (exact attribution between this and adjacent results not fully verifiable from the snippet)
- **16 textbook gold setups on 5 years of 1-minute XAUUSD data, with costs (0.004% fee + 0.002% slippage per side), 196 rule variations:** most lost money after costs, and **stop size was the main driver**. A 200-EMA bounce with a stop of about $0.95 lost about 0.53R per trade to costs (the repo lists −0.567R average after costs). An Asian-range breakout with a stop of about $13 lost only about 0.02R to costs and ended at about +0.022R. Data is open (CC BY 4.0). — [DEV Community post](https://dev.to/apurv_kaushal_b6764a01ddb/we-backtested-16-popular-gold-trading-setups-with-costs-most-lost-money-4p4p); [GitHub repo](https://github.com/apurv-wicko/gold-strategy-tests)
- **A gold backtester with a look-ahead test:** adding a 1.5-pip spread collapsed one tight-stop strategy to −2,798R because the stop was too small relative to spread. — [GitHub akhshayrm/gold-strategy-backtester](https://github.com/akhshayrm/gold-strategy-backtester)
- **12-month FVG test on gold CFDs with a $0.50 spread:** 52% win rate, profit factor 1.18, the weakest instrument in that test. Short sample, methodology not seen. — search summary (source among the XAUUSD FVG results; attribution unclear, treat as weak)
- **Vendor EA "FvgGold" (MT5, XAUUSD M15, January–July 2026):** 45.3% win rate on 64 trades, +48.7%. This is a 6-month, 64-trade in-sample backtest by the author, and the README itself disclaims future performance. Statistically meaningless. — [GitHub foeed/FvgGold-EA](https://github.com/foeed/FvgGold-EA)
- **Liquidity-sweep vendor backtest:** 1,247 trades, profit factor 1.68, published by Backtrex, which sells the backtesting tool. Summaries describe the results as illustrative or unverified. — [Backtrex](https://backtrex.com/en/blog/liquidity-sweep-strategy-backtest-results)
- **Gold EA survey:** "43 popular gold EAs on 11.5 years of data — 1 in 5 blew up the account" (MQL5 blog, July 2026, title only seen). — [MQL5 blog](https://www.mql5.com/en/blogs/post/773167)

### Inferences
- When a control group is used, FVG "fill" statistics show no special magnetism. Price revisits nearby levels whether or not an FVG is there. The few positive signals (Nordman's 5–15 minute hold effect, StatOasis's partial FVG survival) are small, short-lived, and come from futures and equity indices, not gold CFDs.
- Win-rate claims of 70–80% for SMC entries are not supported by any mechanical, cost-inclusive test found. Realistic mechanical win rates at 1:2–1:3 R:R appear to be about 25–30% in FX, which is below breakeven once spread is included.
- For gold, spread relative to stop size matters more than the entry concept. Tight "sniper" FVG stops of a few dollars are where costs take the largest share of R.
- Liquidity-sweep reversals as a standalone rule have essentially no credible independent sample. StatOasis's sweep row had about 9 trades, and the positive sweep test comes from a tool vendor.

### Gaps
- No peer-reviewed or independently replicated FVG backtest on **XAUUSD CFD** data with tick-level spread modelling was found.
- Full methodology, code and out-of-sample splits for the FXBroker-Compass, StatOasis and PuraVidaEdge studies could not be read (fetch blocked). Whether they used walk-forward or out-of-sample testing is unknown.
- No forward-test (live, audited) track record of a mechanical FVG or sweep system on gold was found.
- Discretionary ICT trading cannot be backtested as such. Every mechanical test can be dismissed by proponents as "not real ICT," which is part of the falsifiability problem (see section 3).

## 2. Academic and rigorous analyses of ICT/SMC and of related older concepts (stop runs, gaps, false breakouts, technical analysis profitability)

### Takeaway
The phenomena ICT relabels are real and documented in serious research: stop-loss clustering near round numbers and stop-triggered price cascades (Osler, NY Fed / Journal of Finance), and session volatility patterns. The ICT/SMC *trading rules* have no peer-reviewed validation. The only systematic academic-style test found, a 2026 SSRN preprint on G10 FX, finds "no evidence that ICT/SMC concepts work as literally taught." Separately, profits from classic FX technical rules largely disappeared after the early 1990s.

### Cited Findings
- **Mahadzva (2026), "Smart Money or Costly Folklore? A Systematic Evaluation of ICT/Smart-Money-Concepts Trading Rules in G10 FX" (SSRN, independent author, non-peer-reviewed preprint).** The abstract states: "We find no evidence that ICT/SMC concepts work as literally taught," and calls ICT/SMC retail education built "almost entirely through YouTube and social media, not peer review." The listing dates are inconsistent (written 1 July 2026, posted 14 September 2026). — [SSRN abstract 7430998](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7430998)
- A third-party summary of the same paper says it found **no statistically reliable edge once the rules were made mechanical**, and that **a swept level tended to predict continuation, not the textbook reversal**. This cuts directly against the "liquidity sweep reversal" thesis. Secondary characterisation, not verified against the full paper. — [Quantzee summary](https://quantzee.com/smart-money-concepts-ict-trading-guide/); search summary of [SSRN listing](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7430998)
- One review of 34 sources says none of them validates SMC/ICT as a trading system, and that the "order block" candle and the break-of-structure / change-of-character constructs have no peer-reviewed validation at all. It also says stop clustering and session-time volatility patterns *are* well supported. Commercial site; treat it as a literature summary. — [IndicatorEdge "Smart Money research"](https://indicatoredge.io/smart-money-research)
- **Osler (2003), Journal of Finance (older evidence, flagged):** the first data on individual currency stop-loss and take-profit orders. Take-profit orders cluster at round numbers. Stop-loss orders cluster *just beyond* round numbers: sell stops just below, buy stops just above. — [EconPapers record, J. Finance 58(5):1791–1819](https://econpapers.repec.org/RePEc:bla:jfinan:v:58:y:2003:i:5:p:1791-1819); [NY Fed Staff Report 125](https://www.newyorkfed.org/medialibrary/media/research/staff_reports/sr125.pdf)
- **Osler, NY Fed Staff Report 150, "Stop-Loss Orders and Price Cascades in Currency Markets" (older, flagged):** stop-loss orders propagate trends and are sometimes triggered in waves, contributing to price cascades. Price responds more to stop-loss orders than to take-profit orders. Results are significant over **hours, not days**, and the author says causality is not proven. — [NY Fed SR150](https://www.newyorkfed.org/medialibrary/media/research/staff_reports/sr150.pdf)
- **Price-contingent (stop) trading may account for over half of realised excess kurtosis (fat tails) in currency returns** (older working paper). — [Brandeis WP04](https://www.brandeis.edu/economics/RePEc/brd/doc/Brandeis_WP04.pdf)
- **Neely, Weller & Ulrich (2009), JFQA (older, flagged):** out-of-sample, FX technical rule profits from the 1970s–80s were genuine, not data mining, but for filter and moving-average rules they **had disappeared by the early 1990s**. Returns to less-studied rules declined but "probably have not completely disappeared." The authors read this as consistent with the Adaptive Markets Hypothesis. — [EconPapers JFQA 44(2):467–488](https://econpapers.repec.org/RePEc:cup:jfinqa:v:44:y:2009:i:02:p:467-488_09); [St. Louis Fed WP 2006-046](https://files.stlouisfed.org/files/htdocs/wp/2006/2006-046.pdf)
- Neely & Weller's 2011 review notes that Park & Irwin (2007) had concluded technical analysis was profitable in FX and commodity futures. This more positive, older reading predates the decline findings. — [St. Louis Fed WP 2011-001](https://fraser.stlouisfed.org/docs/publications/frbsl_wp/2011-001.pdf)
- **Day-trader outcomes (equity futures, Brazil):** Chague, De-Losso & Giovannetti, "Day Trading for a Living?" (2019 WP, revised 2020). Of all individuals who began day trading Brazilian equity futures in 2013–2015 and persisted more than 300 days, **97% lost money**, only 1.1% earned more than the minimum wage, and the authors found **no evidence of learning**. A 2025 follow-up (Brazilian Review of Finance) calls day trading "systematically unfavorable" for individuals, a persistent wealth transfer to financial institutions. — [IDEAS/RePEc](https://ideas.repec.org/p/fgv/eesptd/525.html); [EconPapers WP](https://econpapers.repec.org/paper/spawpaper/2019wpecon47.htm); [Brazilian Review of Finance 2025](https://periodicos.fgv.br/rbfin/article/view/94291)

### Inferences
- The "liquidity sweep" idea rests on a real mechanism: stops cluster beyond obvious levels and their triggering can extend moves. But Osler's evidence implies stop triggering tends to **propagate** moves (cascades, continuation) over hours. That matches the Mahadzva finding that sweeps predicted continuation and argues *against* a reliable "sweep then reverse" rule.
- The academic record on older, simpler technical rules in FX shows edges get arbitraged away. A heavily marketed, widely shared retail framework is a poor candidate for a durable edge, a priori.
- The Brazilian day-trading data is not about SMC specifically, but it is the most rigorous whole-population evidence on what happens to people who try to day trade for income.

### Gaps
- No peer-reviewed (journal-published) study of FVG, order blocks or ICT liquidity sweeps was found. The SSRN paper is a preprint by an independent author, and its full tables were not accessible here.
- No academic study specific to stop-hunting or false breakouts in **spot gold / XAUUSD CFDs** was found in this search pass.
- Academic literature on opening gaps in equities exists but was not retrieved here. Its relevance to intraday three-candle "FVGs" is limited anyway.

## 3. Criticisms, failure modes, and controversies

### Takeaway
The credible criticisms are: (a) the rules are vague enough that any outcome can be explained after the fact (low falsifiability and hindsight bias); (b) definitions keep shifting; (c) the founder's results have never been independently audited and his public live-trading attempts have reportedly gone badly; (d) social-media evidence is heavily survivorship-biased; (e) mechanical tests fail and backtests are easily biased by intrabar artifacts and spread modelling. Many critique sources are themselves commercial, and the forum claims are unverified.

### Cited Findings
- **Subjectivity and falsifiability:** two traders applying "the same" rules can mark different structure, liquidity and zones. Any outcome can be explained after the fact, and sweeps before reversals are common by chance, so a sweep before a reversal does not confirm the story. — search summary of [XS.com "SMC Explained Properly"](https://www.xs.com/en/test-blog/smc-smart-money-concepts-explained/) and [IndicatorEdge](https://indicatoredge.io/smart-money-research)
- "A substantial part of the industry" considers ICT's central theory unfalsifiable and its core concepts rebranded from decades-older work (supply/demand, gaps, stop runs). Commercial site's characterisation, not a formal analysis. — [Backtrex "ICT Real Name"](https://backtrex.com/en/blog/ict-real-name-michael-huddleston)
- **Shifting definitions:** a critic notes a student today can find Huddleston explaining the same concept three different ways across 2017, 2022 and 2024, with no changelog. Defenders call this "refinement." — search summary of [Backtrex biography](https://backtrex.com/en/blog/michael-j-huddleston-biography-ict-trader)
- **No audited track record:** the most consistent criticism from systematic traders is that ICT's results have never been audited by an independent third party. Profitable testimonials are overrepresented in ICT forums and Telegram groups while failures stay out of view, a survivorship-bias problem. — [CompleteTradersEdge](https://completetradersedge.com/michael-j-huddleston-ict-inner-circle-trader/); [Backtrex](https://backtrex.com/en/blog/ict-real-name-michael-huddleston)
- **Public live-trading results:** multiple critic sources say Huddleston did poorly in, or "blew his account" in, the **2024 Robbins World Cup** and failed a public "$10k to $1M" challenge. Sources disagree on that challenge's date (2016 vs 2026). Not verified against official Robbins Cup standings. — [Forex Peace Army review](https://www.forexpeacearmy.com/forex-reviews/13001/inner-circle-trader-ICT); [Backtrex biography](https://backtrex.com/en/blog/michael-j-huddleston-biography-ict-trader); [Phidias "Is ICT legit"](https://phidiaspropfirm.com/education/is-ict-legit)
- An anonymous forum claim of a CFTC investigation exists but has **no official source**. Do not repeat it as fact. — [Forex Peace Army forum](https://www.forexpeacearmy.com/community/threads/theinnercircletrader-com-michael-j-huddleston.47183/)
- In 2026 Huddleston reportedly asked to be called "Michael" rather than "ICT" (social-media commentary, anecdotal). — [X post, R. Herman](https://x.com/RHerman/status/2053880573479825911)
- **Backtest artifacts:** in the 995k-trade FX test, the gold subset's high win rate came from allowing take-profit on the fill bar, an intrabar-ordering artifact. — [FXBroker-Compass](https://www.fxbroker-compass.com/en/blog/fx-order-block-fvg-liquidity-sweep-verification)
- **Spread modelling:** most retail backtests use a fixed or average spread, which is a main source of backtest vs live divergence for gold. — [GoldenViperEA "Backtest vs Real Trading"](https://goldenviperea.com/blog/guides/backtest-results-vs-real-trading) (EA vendor blog)
- **Control-group failure:** FVG fill rates equal those of random levels (69% vs 69%; 73.0% vs 72.9%). — [TraderMarkus](https://tradermarkus.com/fair-value-gap/); [Nordman Algorithms](https://www.nordman-algorithms.com/blog/do-fair-value-gaps-work/)

### Inferences
- The main beginner failure mode is likely this: discretionary SMC lets the trader see "obvious" setups on historical charts (hindsight), mark them inconsistently live, and explain every loss as a misread rather than a failed edge. That blocks learning, which fits the Brazilian finding of no learning among persistent day traders.
- "Repainting" in the narrow sense, where an indicator redraws past signals, was not documented for specific SMC indicators in this search. However, FVG and swing/structure indicators necessarily confirm only after later candles close (candle 3 for an FVG; N bars for a swing high/low used in sweeps). If a backtest or a visual chart review does not respect that delay, it will overstate results.
- Survivorship bias is structural. Educators and influencers who profit from selling courses, signals and affiliate broker links have incentives unrelated to trading edge, and losers rarely post.

### Gaps
- No primary-source verification of the 2024 Robbins Cup result (the official standings were not retrieved).
- No rigorous study quantifying survivorship bias in SMC social-media content was found.
- No documentation found of specific popular SMC TradingView indicators repainting.

## 4. Prop firm and community data on SMC trader performance

### Takeaway
No prop firm publishes results broken down by strategy type (SMC vs other), so there is **no direct evidence** on SMC traders' prop outcomes. Aggregate prop data, where most participants are retail discretionary traders and SMC/ICT is very popular among them, shows roughly 5–17% pass a challenge and single-digit percentages of buyers ever receive a payout.

### Cited Findings
- **Topstep 2025 disclosure (firm-published):** 16.8% of all Trading Combines started were completed. 51.8% of individuals who entered one or more Combines reached the Funded level in at least one (many bought multiple attempts). 33.3% of individuals at the Funded level received a payout in 2025. — search summary of [TradeLoggy "What published firm data shows"](https://www.tradeloggy.com/blog/how-many-prop-firm-traders-actually-succeed) and [ForexOp](https://forexop.com/learning/prop-firm-challenge-pass-rate/) (Topstep's own page not retrieved; verify)
- **FTMO:** pass rate of about 8–10% according to an interview with FTMO's CEO republished on FTMO's site. FTMO does not publish official phase-by-phase pass rates. FTMO says it has paid out over $500M since 2015. — [ForexOp](https://forexop.com/learning/prop-firm-challenge-pass-rate/); [ThePropFirmGuide](https://thepropfirmguide.com/prop-firm-statistics/)
- **FPFX Technology dataset (about 300,000 accounts at 10 firms):** about 14% passed a challenge and about 7% received a payout. Roughly 45% of funded traders got at least one payout. The original Finance Magnates report was not verified. — [ChartWhisperer](https://chartwhisperer.ca/prop-firm-statistics); [ThePropFirmGuide](https://thepropfirmguide.com/prop-firm-statistics/)

### Inferences
- Even under favourable conditions (no personal capital at risk beyond the fee, risk rules enforced), roughly 90%+ of challenge attempts fail. Nothing suggests SMC traders beat this base rate. If they did, SMC-focused firms and educators would be expected to publish audited strategy-level statistics, and none were found.

### Gaps
- No prop firm or broker data segmenting performance by SMC/ICT vs other methods.
- No large, audited community dataset (e.g., Myfxbook aggregates) of self-identified SMC traders was found.

## 5. Regulatory statistics on retail CFD losses; leverage and small accounts

### Takeaway
ESMA's 2018 analysis found 74–89% of retail CFD accounts lose money. Mandatory broker disclosures in the EU/UK typically show about 68–80%+ losing accounts over a trailing 12 months. These figures likely *understate* losses because accounts that blew up and closed drop out. EU/UK retail clients are capped at 20:1 leverage on gold, which makes 0.1 lot on a $150 account impossible under those rules. That size only works at offshore high-leverage brokers.

### Cited Findings
- **ESMA (2018):** national regulators' analyses found that usually 74–89% of retail CFD accounts lost money. This range remains the standard fallback wording for brokers without their own figure. — [ZeroToInvest summary](https://zerotoinvest.com/en/reality-check/cfd-loss-rates/); [Exante ESMA risk warning](https://exante.eu/retail_risk_warning/)
- **Broker disclosures** must show the firm's own percentage of losing retail accounts, recalculated quarterly over the trailing 12 months. Examples cited by a secondary source: CMC Markets UK 68%, IG UK 68%, IG International 71%. Not verified against the brokers' live pages. — [ZeroToInvest](https://zerotoinvest.com/en/reality-check/cfd-loss-rates/); [GivenAnalytics 2026](https://www.givenanalytics.com/why-traders-lose-money-2026/)
- The disclosures exclude the worst outcomes because retail traders often close accounts after losing, and the 12-month window makes them closer to a floor than a ceiling. — search summary of [Hyperdash](https://hyperdash.com/learn/why-cfd-traders-lose-money-is-the-game-rigged) / [Pomegra](https://pomegra.io/learn/library/track-d-other-assets/forex/chapter-11-why-retail-forex-trading-is-brutal/retail-forex-loss-statistics)
- **ESMA product intervention (effective 1 August 2018):** retail leverage caps of 30:1 for major FX and **20:1 for gold**, non-major FX and major indices. Mandatory margin close-out at 50% of required margin, per account. Negative balance protection caps losses at account funds (motivated by the January 2015 CHF shock). — [ESMA press release](https://www.esma.europa.eu/press-news/esma-news/esma-adopts-final-product-intervention-measures-cfds-and-binary-options); [ESMA notice esma35-43-1135](https://www.esma.europa.eu/sites/default/files/library/esma35-43-1135_notice_of_pi_decisions_on_cfds_and_binary_options.pdf)

### Inferences
- **Margin arithmetic for the user's setup** (assumes the common 100 oz per standard lot, so 0.1 lot = 10 oz; verify with the broker's contract spec). With gold around $3,600–$5,000 (sources conflict; see section 7), 0.1 lot is $36,000–$50,000 notional on a $150 account, i.e., **240–330× effective leverage**. Required margin is about $1,800–$2,500 at ESMA's 20:1, about $360–$500 at 1:100, and about $72–$100 at 1:500. So **this trade size is only possible at brokers offering roughly 1:300 or more**. Those are typically offshore entities without ESMA/FCA/ASIC-level protections, and their negative balance protection, if any, is a broker policy rather than a regulatory requirement.
- With about $80 of margin and a typical 50% stop-out level, the broker would force-close positions once equity falls to about $40. After two losses of about $53 (equity ≈ $44), the account is at or near stop-out, so ruin effectively comes after two consecutive losses (see section 6).
- The regulatory loss rates (68–89%) are for *all* retail CFD traders, most of whom use far less effective leverage than 240×. A 240–330× position on a $150 account sits in the riskiest tail of that population.

### Gaps
- No regulator-published 2025–2026 update of the 74–89% figure was found. FCA and ASIC (e.g., ASIC's 2019–2021 CFD review) figures were not retrieved in this pass.
- The user's broker and jurisdiction are unknown. Leverage, stop-out level and negative balance protection must be checked on that broker's own documents.

## 6. Risk-of-ruin math for $150 account, 0.1 lot gold, −$50 losing day / +$100 winning day

### Takeaway
Before costs the setup needs a 33.3% win rate to break even. With a typical $0.30 spread ($3 per trade at 0.1 lot) it needs 35.3%, and with $0.50 ($5) it needs 36.7%. Because two net losses in a row wipe out the account once costs are included, risk of ruin is very high even for a genuinely profitable trader: at a 50% win rate there is about a 40% chance of losing the account. At the 26–29% win rates that mechanical FVG tests actually show, ruin within 60 trading days is about 96–99%.

### Cited Findings
- Win-rate inputs from evidence: mechanical FVG-retrace entries at 2–3R targets won 25.9% of trades (28.8% on a subset, vs 31.9% for random entries). — [FXBroker-Compass](https://www.fxbroker-compass.com/en/blog/fx-order-block-fvg-liquidity-sweep-verification)
- Cost inputs: standard-account gold spreads are about $0.20–$0.55 per ounce in normal hours, and about $0.80–$3.00 or more at NFP/CPI/FOMC release ticks. — [GoldenViperEA spreads](https://goldenviperea.com/blog/gold-trading/xauusd-slippage-and-spreads); [UnitedKings](https://unitedkings.net/xauusd-spread-explained-gold-traders/) (see section 7)
- **Computed in this session** with a Python dynamic-programming model checked by Monte Carlo (scripts at `/tmp/claude-0/-home-user-ocean/659d682a-3581-5bfa-9469-3b6dad8033cd/scratchpad/ror.py` and `ror2.py`). Assumptions: one trade per day, fixed 0.1 lot, independent outcomes, spread charged on every trade (net win = $100 − cost, net loss = $50 + cost). "Ruin" means equity falls below one full loss, so the next stop can't be afforded (in practice a broker margin stop-out would hit around here). Under these assumptions:

| Spread cost per trade | Net win / net loss | Break-even win rate |
|---|---|---|
| $0 | +$100 / −$50 | 33.3% |
| $3 ($0.30 spread) | +$97 / −$53 | 35.3% |
| $5 ($0.50 spread) | +$95 / −$55 | 36.7% |

Probability of ruin with a **$3 cost per trade** (realistic standard account):

| Win rate | EV per trade | P(ruin) within 20 trading days | within 60 days | within 250 days | P(reach $300 before ruin) |
|---|---|---|---|---|---|
| 26% (FVG test result) | −$14.0 | — | **98.7%** (MC) | — | 0.7% (MC: equity ≥ $300 at day 60) |
| 29% | −$9.5 | — | **96.1%** (MC) | — | 2.7% (MC: equity ≥ $300 at day 60) |
| 30% | −$8.0 | 84.5% | 95.0% | 99.7% | 25.0% |
| 35% | −$0.5 | 73.7% | 84.7% | 92.9% | 35.2% |
| 40% | +$7.0 | 61.4% | 69.3% | 73.4% | 45.6% |
| 45% | +$14.5 | 49.2% | 53.2% | 54.0% | 55.9% |
| 50% | +$22.0 | 38.0% | 39.6% | 39.7% | 65.0% |
| 55% | +$29.5 | 28.6% | 29.1% | 29.1% | 72.9% |
| 60% | +$37.0 | 21.1% | 21.2% | 21.2% | 79.5% |

(For comparison at $0 cost, ruin within 250 days is 81.7% at a 35% win rate, 55.6% at 40%, and 23.6% at 50%. Zero cost is lower because three losses are needed, $150 → $100 → $50, instead of two.)

- **Two-loss fragility:** with any spread cost, two consecutive losses ($106–$110) leave the account below the next stop size. The chance the *first two* trades both lose is 36% at a 40% win rate, 25% at 50%, and 16% at 60% (computed).
- **Slippage stress test (computed, Monte Carlo, 40,000 paths, 60 days, $3 spread):** if 10% of losses carry an extra $30 (a $3 gold move beyond the stop, plausible around news), ruin rises from 69.3% to 73.4% at a 40% win rate and from 39.6% to 42.2% at 50%.

### Inferences
- The R:R (1:2) is not the problem. Position size is: each loss is 33–37% of the account, so even a profitable edge faces a high chance of early wipeout. A conventional 1–2% risk per trade on $150 means $1.50–$3 at risk, which at gold's minimum 0.01 lot (1 oz) allows a stop of only about $1.50–$3. That is inside normal noise and spread, so a $150 account basically cannot trade gold at "professional" risk levels.
- A **$5 stop** ($50 at 0.1 lot) is small relative to gold's recent daily ranges ($100–$200 swings reported as routine in 2026). Stop-outs from noise will be frequent, and spread ($0.30) alone is about 6% of the risk on every trade, rising to 16–60% of the risk if entering near news when spreads hit $0.80–$3.
- "$50 loss per losing day" assumes the stop always fills at the price set. Gaps (weekend opens, news spikes) can fill beyond the stop. With no negative balance protection, losses could exceed the deposit.
- The evidence-based expectation for a mechanical FVG/sweep approach is a win rate below the 35–37% break-even, which means near-certain loss of the account within weeks. Even optimistic assumptions (a 50% win rate, which no independent mechanical test has shown) leave about a 40% chance of losing the $150.

### Gaps
- The model assumes independent trades and fixed size. Real traders often increase size after losses ("revenge trading") or trade more than once a day, both of which raise ruin probability. Not modelled.
- Swap/overnight financing and commissions (on raw accounts) are excluded.
- Actual broker stop-out levels vary (often 20–50% margin level offshore), which shifts the exact ruin point by about one trade.

## 7. Gold-specific factors: spreads, news spikes, 2025–2026 volatility regime

### Takeaway
Gold's 2026 regime has been extremely volatile: a record near $5,600 in late January 2026, then a record one-day drop of more than 14% and a fall of up to about 19% from the peak. Routine $100–$200 daily swings dwarf a $5 stop. Normal spreads are about $0.20–$0.55 on standard accounts but blow out to $0.80–$3 or more for 30–60 seconds around NFP, CPI and FOMC, with added slippage.

### Cited Findings
- **Record high:** gold peaked at about $5,589–$5,602 around 26–29 January 2026 (sources differ by data feed). — [EBC Financial](https://www.ebc.com/forex/gold-highest-price-ever-xauusd-record-2026); [TradingNews](https://www.tradingnews.com/news/gold-price-forecast-2026-xau-usd-defends-5k-usd)
- **Crash:** after the $5,595 high, gold fell more than 14% in one day, described as the largest one-day loss on record, and lost close to 19% before finding support. — [TheGoldForecast](https://thegoldforecast.com/gold/2026/golds-volatile-quarter-record-highs-structural-support); [EBC](https://www.ebc.com/forex/gold-highest-price-ever-xauusd-record-2026)
- **Current level is unclear:** one late-November 2026 source puts gold near $3,629 and describes a 15-month low, while another headline says XAU/USD "holds $5,000." These conflict and should be checked live. — [FXEmpire](https://www.fxempire.com/forecasts/article/gold-xauusd-price-forecast-rebound-faces-3689-87-test-as-dollar-holds-firm-1648310); contradicted by [TradingNews](https://www.tradingnews.com/news/gold-price-forecast-2026-xau-usd-defends-5k-usd)
- **Daily range:** "daily swings of $100–$200 have become routine," while ATR has drifted lower from the peak stress days. Qualitative, no exact ATR given. — search summary of [TheGoldForecast](https://thegoldforecast.com/gold/2026/golds-volatile-quarter-record-highs-structural-support)
- **Normal spreads:** standard commission-free accounts are about $0.20–$0.35 per ounce in one estimate and $0.35–$0.55 on markup accounts in another. ECN/raw accounts are about $0.15–$0.35 plus commission. — [GoldenViperEA](https://goldenviperea.com/blog/gold-trading/xauusd-slippage-and-spreads); [UnitedKings](https://unitedkings.net/xauusd-spread-explained-gold-traders/); [FXNX spread log](https://fxnx.com/en/blog/xauusd-spread-dated-log-measured-cost-changes) (broker-affiliated or EA blogs; units, pips vs cents, are used inconsistently)
- **News spreads:** $1.00 or more is common even at ECN brokers during major news, and $0.80–$3.00 at the release tick. Some sources report far larger figures. Spikes typically last 30–60 seconds around NFP, CPI and FOMC. — [GoldenViperEA](https://goldenviperea.com/blog/gold-trading/xauusd-slippage-and-spreads); [ForTraders news impact](https://fortraders.com/blog/how-news-events-impact-forex-and-indices-markets)
- **Slippage:** about 1–4 points normally on standard accounts and about $0.20–$0.50 during NFP/FOMC. Requotes or rejections are possible. Sources suggest waiting 60–90 seconds after releases before using market orders. — [GoldenViperEA estimate guide](https://goldenviperea.com/blog/tutorials/estimate-slippage-spread-impact-gold-eas); [ForTraders slippage](https://fortraders.com/blog/slippage-impact-prop-trading-performance)

### Inferences
- At 0.1 lot, a news-tick spread of $1–$3 costs $10–$30 on entry alone, i.e., 20–60% of the planned $50 risk, before any slippage on the stop. ICT "kill zones" and many FVG setups form around the London and New York opens, which overlap US data releases (08:30 ET), so this cost exposure is not occasional.
- The 2026 volatility regime (record highs, a record one-day crash, $100–$200 daily swings) makes a fixed $5 stop extremely likely to be hit by noise, and large gaps through stops more likely, which pushes realised losses above the planned $50.
- Higher volatility also inflates apparent fill rates. When price moves more, it revisits more nearby levels, random or not, so FVG "fill" statistics in 2025–2026 gold say even less about edge.

### Gaps
- No independently measured 2025–2026 XAUUSD spread dataset across major retail brokers was found. Figures come from broker or EA blogs with inconsistent units.
- No exact 2026 XAUUSD daily ATR value was found (check a live platform).
- The current gold price at the time of writing is uncertain because the sources conflict (about $3,600 vs about $5,000). This changes the margin figures in section 5 proportionally, but not the conclusion.
