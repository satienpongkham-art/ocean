# Gold Desk — Plan 2 of 3: Cloud Watcher (Apps Script) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Google Apps Script watcher, delivered as one generated `GoldDesk.gs` file, that runs the Plan 1 engine every 5 minutes on real XAU/USD prices.
- It calls Gemini for the LLM parts, sends grade-A alerts and brake messages to Telegram, and stores everything in a Google Sheet.
- It serves a JSON API for the Plan 3 app.

**Architecture:**
- All logic is pure ES modules under `gold/gas/`, under the same syntax rules as `gold/engine/`. Modules talk to the outside world only through an injected `io` object, so Node tests use in-memory fakes.
- A Node bundler wraps every engine and gas module into an IIFE inside a single `gold/apps-script/GoldDesk.gs`, then appends the hand-written GAS glue `gold/gas/entry.gs`.
  - The glue builds the real `io` from `UrlFetchApp`, `SpreadsheetApp`, `PropertiesService` and `LockService`.
  - The glue also defines the GAS entry points: `doGet`, `doPost`, `onWatch`, `onNightly`, `setup`, `selfTest`.
- An end-to-end test loads the generated file in `node:vm` with fake GAS services.

**Tech Stack:**
- Node 22 with `node:test` and `node:vm`
- Google Apps Script (V8 runtime)
- APIs: Twelve Data REST, Gemini `generateContent` (JSON mode), Telegram Bot API
- Calendar: the Forex Factory weekly JSON feed
- Headlines: Google News RSS

**Spec:** `docs/superpowers/specs/2026-12-13-gold-desk-design.md` (§5, §6.1–6.13, §8). Plan 1: `docs/superpowers/plans/2026-12-13-gold-desk-engine.md`.

**Facts verified before writing (2026-12-13):**
- **Twelve Data free plan** serves XAU/USD 5min/1h/4h when authenticated with `Authorization: apikey KEY`.
  - It returns up to 5000 bars per call, paging back with `end_date`; 6 pages were fetched without error.
  - Values are strings, `datetime` is `YYYY-MM-DD HH:MM:SS` in the `timezone=UTC` param, and rows come newest first.
  - It quotes **24/7**: closed hours are filled with flat bars. `marketHoursOnly` (Plan 1, commit 8b97233) drops them.
- **Gemini:**
  - `gemini-flash-latest` works with `responseMimeType: application/json` plus `responseSchema`; it answered in Thai, about 700 tokens per call.
  - `gemini-2.5-flash` and `gemini-2.5-flash-lite` return 404.
- **Daily break:** the market's break follows New York time (21:00 UTC summer, 22:00 UTC winter). Plan 1's `isMarketOpen` now follows it.

## Global Constraints

- **File locations:**
  - New pure modules → `gold/gas/*.js`
  - GAS glue → `gold/gas/entry.gs`
  - Bundler → `gold/tools/build-gas.mjs`
  - Generated file → `gold/apps-script/GoldDesk.gs`
  - Tests → `gold/tests/gas-*.test.mjs`
  - Never modify Advisor Desk files: `index.html`, `js/`, `css/`, `data/`, `sw.js`, root `tests/`, `apps-script/Code.gs`.
- **Syntax rules (shared with the engine):**
  - `gold/gas/*.js` follows Plan 1's syntax rules: imports only as `import { a, b } from './x.js';` (relative paths, `../engine/x.js` allowed); exports only `export function` / `export const`; no `?.`, `??`, `#private`, default exports or top-level `await`.
  - Modules have no GAS globals and no Node built-ins: time arrives as `now` (ms UTC), and every side effect goes through `io`.
- **Secrets** (`TWELVEDATA_KEY`, `GEMINI_KEY`, `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`, `APP_SECRET`):
  - They live only in Script Properties.
  - They never appear in the repo, Sheet tabs, logs, error strings, URLs or API responses.
  - Keys travel in headers. Telegram's token is part of its URL path by design, so a Telegram URL is never logged.
- **LLM outputs** only reach the engine through validators that keep `score`, `confidence`, `reason`, `verdict`, `longCase`, `shortCase` and `lessons`, clamped to their ranges. Prices, lots and levels from an LLM are discarded.
- **Quotas:**
  - Twelve Data: at most 780 calls per UTC day (counter in state), and the backfill waits 8 s between calls.
  - Gemini: at most 150 calls per trading day (counter in state). Any failure or 429 → AI offline for 15 min, and the rule stand-ins are used.
  - Apps Script: every run must finish within 5 min; the nightly job checks elapsed time before tuning.
- **Output style:**
  - User-facing text (Telegram, API `error`, status labels, Sheet headers) is Thai.
  - Times shown to the user are Bangkok time.
  - Prices shown to the user include `cfg.brokerOffset`.
- **Generated file:** `gold/apps-script/GoldDesk.gs` must equal the output of `node gold/tools/build-gas.mjs`. Every task that changes `gold/engine` or `gold/gas` regenerates and commits it.
- **Commands:**
  - Run all gold tests with `node --test gold/tests/*.test.mjs`.
  - No new dependencies, no `package.json`.

## Review Focus

1. **Price feed failure mid-day** (HTTP 429/5xx, `{"status":"error"}`, empty `values`):
   - no signal and no crash
   - `status.priceAgeMin` grows
   - one stale alert after 20 min in market hours
   - quota counter still respected
   - Tests: Task 2 (parse), Task 7 (watch).
2. **Gemini misbehaves** (malformed JSON, missing fields, extra `entry`/`sl` fields, 429, 404 model):
   - validators drop the bad output, rules take over, `ai.offlineUntil` is set
   - no further AI calls that tick or until expiry
   - the Gate is never loosened
   - Tests: Task 4, Task 7.
3. **Duplicate or forbidden Telegram messages:**
   - the same plan on consecutive ticks → one alert
   - while locked → no signal alerts, and exactly one "ล็อกแล้ว" per lock
   - a failed send retries next tick without duplicating
   - Tests: Task 5.
4. **Fresh install with missing Script Properties:**
   - `selfTest` names each missing one in Thai
   - `onWatch` does nothing but record `status.error` once
   - the API answers `ok:false` with a Thai reason
   - Tests: Task 9, Task 10.
5. **Trigger and app writing state at the same time:** every state read-modify-write (watch, nightly, doPost) runs inside the script lock. The e2e fake lock asserts no nested or unlocked state write. Test: Task 10.

---

## File Structure

| File | Responsibility |
|---|---|
| `gold/tools/build-gas.mjs` | bundle engine + gas modules + `entry.gs` → `GoldDesk.gs`; `--check` |
| `gold/gas/prices.js` | Twelve Data URLs, parsing, merging bars, backfill paging |
| `gold/gas/news.js` | Forex Factory calendar → `CalEvent[]`; RSS titles |
| `gold/gas/ai.js` | Gemini request builders, response parsing, validators, evidence pack, AI health/budget |
| `gold/gas/notify.js` | Telegram texts and the decide-what-to-send state machine |
| `gold/gas/store.js` | KV chunking, state/settings defaults, cfg assembly, Sheet tab schemas and row mappers |
| `gold/gas/watch.js` | `runWatch(io, now, opts)`: one 5-minute tick, plus auto-tracking of logged trades |
| `gold/gas/job.js` | `runNightlyJob(io, now)`, `runBackfill(io, now)`, history store |
| `gold/gas/api.js` | `handleGet` / `handlePost` for the app |
| `gold/gas/selftest.js` | `selfTestReport`, `findChatId` |
| `gold/gas/entry.gs` | GAS glue: real `io`, chart PNG, triggers, global entry points |
| `gold/apps-script/GoldDesk.gs` | generated, committed |
| `gold/apps-script/README.md` | Thai step-by-step install guide |
| `gold/tests/helpers/fake-io.mjs` | in-memory `io` for module tests |
| `gold/tests/helpers/fake-gas.mjs` | fake GAS globals for the e2e vm test |

## Shared Types

```text
Io {
  props: { get(name):string|null, set(name, value):void },
  kv:    { get(key):any|null, set(key, value):void },                 // JSON values, chunked in tab 'state'
  log:   { append(tab, rows:any[][]):void, upsert(tab, id:string, row:any[]):void },
  http:  { fetch(url, {method?, headers?, payload?}) : {code:number, text:string} },  // never throws
  chartPng(bars:{h1:Candle[], h4:Candle[]}) : string|null,           // base64 PNG or null when unavailable
  sleep(ms):void, lock(fn):any                                       // lock: run fn holding the script lock
}
State (kv 'state') {
  v:1, m5:Candle[] /*≤3600 open-market closed bars*/, lastBarAt, lastFastAt, lastSlowAt, lastNightlyDay,
  frame:Frame|null, plan:Plan|null, gate:GateResult|null, votes:Vote[], factors:object|null /*runFastCycle res.factors*/,
  paper:{plan, outcome, votes, situation}[], memory:MemEntry[], weights:{}, health:{}, tuned:{[setup]:object},
  calendar:{events:CalEvent[], fetchedAt:number|null},
  ai:{offlineUntil:number|null, day:number|null, calls:number, lastError:string|null},
  td:{day:number|null, calls:number, lastError:string|null},
  notify:{sent:{[key]:number}, lockFor:number|null, dayEndFor:number|null, staleAt:number|null, lastError:string|null},
  view:{text:string, at:number, reply:string|null}|null,      // user's own view of the day + the system's evidence reply
  reflectQueue:string[],                                        // trade ids closed since the last tick, awaiting AI reflection
  parts:{[part]:{at:number, summary:string}},
  status:{error:string|null, priceAgeMin:number|null, closed:boolean, lastRunAt:number|null}
}
Trades: kv 'trades' (Trade[] — Plan 1 shape + optional `auto:true`), mirrored to tab 'trades'.
Settings: kv 'settings' (partial Cfg; whitelist in Task 6).  Balance: kv 'balance' {value, at}.
History: kv 'h:YYYY-MM' (Candle[] of that UTC month, open-market bars only).
```

---

### Task 1: GAS bundler

**Files:**
- Create: `gold/tools/build-gas.mjs`, `gold/gas/entry.gs` (stub: a header comment and `function gdVersion() { return 'gold-desk'; }`), `gold/apps-script/GoldDesk.gs` (generated)
- Test: `gold/tests/gas-bundle.test.mjs`

**Interfaces:**
- Produces: `buildGas({root}) -> string` (exported from `build-gas.mjs`). Run as a CLI: no args writes the file; `--check` exits 1 if the committed file differs.
- Generated shape: `var GD = {};` then, per module in dependency order (ties alphabetical):

```js
GD['engine/market.js'] = (function () {
  'use strict';
  const etOffsetHours = GD['engine/x.js'].etOffsetHours;   // one line per imported name
  /* module body, import lines removed, leading `export ` removed */
  return { isMarketOpen: isMarketOpen, etOffsetHours: etOffsetHours };
})();
```

  Module ids are paths relative to `gold/`. Imports are resolved relative to the importing file. An import cycle throws. A module importing a name the target does not export throws. The file starts with a Thai header: generated, do not edit, regenerate with `node gold/tools/build-gas.mjs`. `entry.gs` is appended verbatim last.

- [ ] **Step 1: Write the failing tests**
  - `committed file is up to date`: `buildGas({root})` === contents of `gold/apps-script/GoldDesk.gs`.
  - `bundle runs the engine like the ES modules`: evaluate the bundle with `vm.runInNewContext(src, {})`. Then run `GD['engine/cycle.js'].runFastCycle` and the ES-module `runFastCycle` on the same synthetic context (seed 11, 'up', 40 days, i = 5000, frame from `runSlowCycle`). Assert `JSON.stringify` of `{status, plan, gate}` is equal.
  - `rejects cycles and missing exports`: `buildGas` on a temp root with `a.js` ↔ `b.js` importing each other throws `/cycle/`, and on an import of an unknown name throws `/export/`.
- [ ] **Step 2: Run** `node --test gold/tests/gas-bundle.test.mjs`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** with regexes over the constrained syntax:
  - imports: `/^import \{([^}]+)\} from '([^']+)';$/gm`
  - exports: `/^export (?:function|const) (\w+)/gm`
  - The temp-root test passes `root` pointing at a directory containing `gas/` (and optionally `engine/`).
- [ ] **Step 4: Run** `node gold/tools/build-gas.mjs`, then the test. Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "gold: Apps Script bundler"`.

---

### Task 2: Prices (Twelve Data)

**Files:** Create `gold/gas/prices.js`. Test: `gold/tests/gas-prices.test.mjs`.

**Interfaces:**
- Consumes: `normalize`, `marketHoursOnly`, `closedOnly` (engine/candles.js).
- Produces:
  - `TD_BASE = 'https://api.twelvedata.com'`
  - `tdRequest({key, outputsize, endDate?}) -> {url, headers}`
    - url = `TD_BASE + '/time_series?symbol=XAU/USD&interval=5min&outputsize=N&timezone=UTC[&end_date=YYYY-MM-DD HH:MM:SS, URL-encoded]'`
    - headers = `{Authorization: 'apikey ' + key}`. The key never appears in the url.
  - `parseTd(code, text) -> {ok:true, bars:Candle[]} | {ok:false, error:string}`
    - Numbers are parsed and bars sorted ascending.
    - The Thai error covers HTTP ≠ 200, non-JSON, `status:'error'` (includes `code`, never the key), and missing `values`.
  - `mergeBars(stored, fresh, now, cap) -> Candle[]`: normalize(stored ∪ fresh) → `marketHoursOnly` → `closedOnly(now, 5)` → last `cap`.
  - `fetchLatest(io, key, n) -> parseTd result`: one call.
  - `backfillPages(io, key, pages, sleepMs) -> {bars, calls, error}`: pages back with `end_date` = oldest − 5 min, stops on error/empty, and calls `io.sleep(sleepMs)` between calls.
- [ ] **Step 1: Write the failing tests:**
  - url has no key and the header carries it
  - `parseTd` on a 3-row fixture in Twelve Data shape (strings, newest first, `datetime` UTC) → ascending numeric bars with `t` = `Date.parse(datetime+'Z')`
  - `parseTd(200, '{"code":401,"message":"…","status":"error"}')` → `ok:false` and the error contains `401`
  - `parseTd(429, '')` and `parseTd(200, 'oops')` → `ok:false`
  - `mergeBars` drops a Saturday bar and an unclosed bar, dedupes, and caps
  - `backfillPages` with a fake `io.http` returning two pages then an error → 2 pages merged, 3 calls, 2 sleeps, `error` set
- [ ] **Step 2–4:** run (FAIL) → implement → run (PASS); regenerate the bundle; the full gold suite passes.
- [ ] **Step 5: Commit** `git commit -m "gold: Twelve Data adapter"`.

---

### Task 3: News (calendar + headlines)

**Files:** Create `gold/gas/news.js`. Test: `gold/tests/gas-news.test.mjs`.

**Interfaces:**
- Produces:
  - `FF_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json'`
  - `RSS_URL = 'https://news.google.com/rss/search?q=gold+price+OR+federal+reserve+OR+dollar&hl=en-US&gl=US&ceid=US:en'`
  - `parseCalendar(text) -> CalEvent[]`:
    - The input is an array of `{title, country, date /*ISO with offset*/, impact:'High'|'Medium'|'Low'|'Holiday'}`.
    - Each event maps to `{t:Date.parse(date), title, impact:'high'|'medium'|'low', currency:country}`.
    - Holidays and unparsable rows are skipped; the output is sorted.
    - Non-JSON input → `[]`.
  - `parseRssTitles(xml, max) -> string[]`: `<item>…<title>` text with CDATA, `&amp;`, `&quot;` and `&#39;` decoded; ≤ `max`.
  - `upcoming(events, now, hours) -> CalEvent[]`: USD high/medium events in `[now − 1h, now + hours]`.
- [ ] **Step 1: Write the failing tests:**
  - a 4-row calendar fixture (one Holiday, one EUR, one USD High at `2026-12-15T08:30:00-05:00`, one bad date) → 2 events, the USD one with `t = U('2026-12-15T13:30:00')`
  - `parseCalendar('<html>')` → `[]`
  - RSS fixture with a CDATA title and an `&amp;` → decoded titles, capped at `max`
  - `upcoming` window edges
- [ ] **Step 2–5:** as Task 2. Commit `git commit -m "gold: news calendar and headlines"`.

---

### Task 4: Gemini adapter

**Files:** Create `gold/gas/ai.js`. Modify `gold/engine/config.js` (the `ai` block). Test: `gold/tests/gas-ai.test.mjs`.

**Interfaces:**
- Consumes: `Vote`/`Debate` shapes (Plan 1), `dayStart`.
- Produces:
  - `MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest']`
  - `geminiRequest({model, key, parts, schema}) -> {url, headers, payload}`
    - url `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`
    - headers `{'x-goog-api-key': key, 'Content-Type': 'application/json'}`
    - payload has `generationConfig {responseMimeType:'application/json', responseSchema, temperature:0.2}`
  - `parseGemini(code, text) -> {ok:true, value:object} | {ok:false, error, retryable:boolean, modelGone:boolean}`
    - Reads `candidates[0].content.parts[].text` joined, then `JSON.parse`.
    - `retryable` is true for 429/5xx; `modelGone` is true for 404.
  - Validators:
    - `toVote(agent, obj)`: requires numeric `score` and `confidence`; clamps to [-1,1] / [0,1]; `reason` comes from `obj.reason_th` (string, ≤ 300 chars); `source:'ai'`; invalid → `null`.
    - `toDebate(obj)`: verdict ∈ {long, short, no-trade}; `longCase`/`shortCase` are ≤ 5 strings each; else `null`.
      - It carries optional `viewReply` (string ≤ 400; only when the prompt included a user view) as `debate.viewReply`.
    - `toLessons(obj)`: ≤ 3 non-empty strings of ≤ 200 chars, or `null`.
    - Unknown keys (`entry`, `sl`, `tp`, `lots`, `price`…) never appear in validator output.
  - Prompt builders:
    - Shapes:
      - `newsPrompt(events, titles, now)`, `chartPrompt(levels)`, `sidePrompt(side:'long'|'short', pack)` and `facilitatorPrompt(pack, longCase, shortCase, userView|null)` return `{parts, schema}`.
      - `reflectPrompt(stats)` returns `{parts, schema}` as well. It is used for the nightly pass, and for a single closed trade with `stats = {trade, plan|null, gate|null, votes}`.
    - Every prompt states in Thai and English that the model must not give prices, SL, TP or lot sizes, and must answer in Thai.
    - `chartPrompt` adds two `inlineData` PNG parts at call time.
    - With a `userView`, the facilitator must answer it with evidence from the pack, agreeing or disagreeing (spec a-5 "โต้แย้งมุมมองผู้ใช้ด้วยหลักฐาน"), in `viewReply`.
  - `evidencePack(f, regime, votes, events, userRules) -> string`: a compact text with price, trend 4H/1H, ADX, RSI15, ATR percentile, the nearest levels, the session, rule votes, upcoming events and the user's own rules (`settings.userRules`, the KB text of spec §6.2).
  - `aiAllowed(aiState, now, cfg) -> boolean`: not offline, and calls today < `cfg.ai.maxCallsPerDay` (150; the day is `dayStart`).
  - `aiAfter(aiState, now, result) -> aiState`: counts the call; a failure sets `offlineUntil = now + 15 min` and `lastError` (Thai, no key).
  - `callAi(io, key, aiState, now, cfg, prompt, images?) -> {value|null, ai:aiState}`:
    - Tries `MODELS` in order only on `modelGone`.
    - Stops at the first failure otherwise, and never calls when `!aiAllowed`.
- Config additions in `gold/engine/config.js`: `ai: { maxCallsPerDay: 150, offlineMin: 15 }` (engine test `basics` still passes).
- [ ] **Step 1: Write the failing tests:**
  - request url, headers and schema; the key is never in the url
  - `parseGemini` on a captured-shape success fixture → value. Also cover `429` → retryable, `404` → modelGone, and a `text` that is not JSON → `ok:false`.
  - `toVote('news', {score: 3, confidence: -1, reason_th: 'x', entry: 2000, sl: 1990})` → score 1, confidence 0, no `entry`/`sl` keys. `toVote('news', {score:'a'})` → null.
  - `toDebate({verdict:'buy'})` → null
  - prompts contain the no-prices rule
  - `callAi`:
    - with a fake `io.http` returning 404 then success → 2 calls and the value
    - with 429 → 1 call, `offlineUntil` set, and a second `callAi` in the same window makes 0 calls
    - the budget cap stops calls at 150
- [ ] **Step 2–5:** as Task 2. Commit `git commit -m "gold: Gemini adapter with validators and budget"`.

---

### Task 5: Telegram notifications

**Files:** Create `gold/gas/notify.js`. Test: `gold/tests/gas-notify.test.mjs`.

**Interfaces:**
- Consumes: `dayStart`.
- Produces:
  - `tgRequest(token, chatId, text) -> {url, payload}`: `https://api.telegram.org/bot<token>/sendMessage`, payload `{chat_id, text, parse_mode:'HTML', disable_web_page_preview:true}`.
  - Texts (Thai; prices with `brokerOffset`; times BKK `HH:MM`):
    - `alertText(plan, frame, cfg)`: grade, side, setup, entry type, Entry/SL/TP1/TP2, lots, valid until, the top-2 reasons from `plan.explanation`, and "ตามแผน ไม่ใช่คำสั่ง — กดเองใน MT5".
    - `lockText(brake, cfg)`: reason and the time it lifts.
    - `dayEndText(brake)`: reminds the user to close the day in the app.
    - `staleText(ageMin)`
  - `decideMessages(nstate, {plan, brake, now, cfg, priceAgeMin, marketOpen}) -> {messages:{key, text}[], next:nstate}`. Rules:
    - Grade-A alert only when `plan.grade==='A'`, `!brake.locked` and `!(brake.pausedUntil > now)`.
      - Key: `'A|' + setup + '|' + side`.
      - Suppressed while `sent[key] > now − validBars15m·15 min`.
    - Lock message once per `brake.lockedUntil` (`nstate.lockFor`).
    - Day-end reminder once per trading day, at or after `cfg.dayEndReminder` (BKK `HH:MM`).
    - Stale alert when `marketOpen && priceAgeMin ≥ 20`, at most once per 2 h.
    - `next` records only the *candidate* keys. `markSent(nstate, keys, now)` is applied by the caller after a successful send, so a failed send retries.
  - `sendAll(io, token, chatId, messages) -> {sentKeys, error}`: `error` is a Thai text without the token. The caller stores it in `notify.lastError`, and a later success clears it.
- [ ] **Step 1: Write the failing tests:**
  - A plan on two consecutive ticks → 1 alert after `markSent`.
  - Failed send (fake returns 500) → nothing marked, so the same message comes again next tick.
  - Locked brake:
    - no alert
    - exactly one lock message across 3 ticks
    - a new lock on the next day → a new message
  - Paused → no alert.
  - Day-end at 22:59 BKK → none; at 23:00 → one; at 23:05 → none.
  - Stale at 19 min → none; at 20 → one; at 60 → none; at 2 h 20 → one.
  - `alertText` shows `brokerOffset`-shifted prices and no `NaN`.
- [ ] **Step 2–5:** as Task 2. Commit `git commit -m "gold: Telegram notifications"`.

---

### Task 6: Store, state and settings

**Files:** Create `gold/gas/store.js`. Test: `gold/tests/gas-store.test.mjs`. Create `gold/tests/helpers/fake-io.mjs`.

**Interfaces:**
- Consumes: `withDefaults`, `DEFAULTS`.
- Produces:
  - `CHUNK = 40000`
  - `toCells(value) -> string[]` (JSON split into ≤ CHUNK pieces), `fromCells(cells) -> any|null` (null for empty or corrupt input)
  - `TABS = {state, config, frames, signals, trades, outcomes, memory, lessons, weights, metrics, trace}` → Thai header arrays (`state`: `key | updatedAt | json…`). This is spec §6.9's list plus `state`.
  - Row mappers producing BKK-time text plus key columns plus a trailing JSON column:
    - `configRows(settings)`: one `[path, value]` row per whitelisted key; there are never secrets in settings.
    - `frameRow(frame)`, `signalRow(plan)`, `tradeRow(trade)`
    - `outcomeRow(rec)`, `memoryRow(entry)`, `lessonRow(at, lessons, source)`
    - `weightsRow(at, weights)`, `metricsRow(at, metrics, health)`, `traceRow(at, kind, parts, note)`
  - `newState() -> State` (all fields per Shared Types).
  - `loadState(io)`: `newState()` merged with the stored state, so missing fields get defaults; `saveState(io, s)`.
  - `SETTINGS_KEYS`: the whitelist of patchable paths:
    - `equity`, `riskPct`, `brokerOffset`, `spread`, `slippage`, `commissionPerLot`, `dayEndReminder`
    - `slowEveryMin` (60 or 120 only; spec §8.3 drops to 2 h if the Gemini quota is short)
    - `brake.*`, `gate.minRR`, `grade.a`, `grade.b`, `userRules` (string ≤ 2000)
  - `applySettings(cur, patch) -> {settings, rejected:string[]}`: type-checks numbers (finite, in a sane range per key) and strings.
  - `cfgFrom(settings, tuned) -> Cfg`: `withDefaults(settings)`, then each `tuned[setup]` replaces `setupParams[setup]`.
  - `fake-io.mjs` exports `fakeIo({props, responses})`:
    - in-memory `kv` (stores `fromCells(toCells(v))` so tests exercise chunking) and `log` (records rows per tab)
    - `http` answers from a queue or a function `(url, opts) => {code, text}`
    - `chartPng` returns `'iVBOR...'` unless set to `null`
    - `sleep` is recorded, and `lock` counts depth
- [ ] **Step 1: Write the failing tests:**
  - `toCells`/`fromCells` round-trip a 150 KB value with ≥ 4 cells, and garbage → null
  - `loadState` fills defaults for a stored `{v:1, m5:[]}`
  - `applySettings` accepts `{brake:{maxTradesPerDay:2}}`, rejects `{riskPct: 50}`, `{secret:'x'}` and `{brake:{maxTradesPerDay:'a'}}`
  - `cfgFrom` applies `tuned`
  - every row mapper returns `TABS[tab].length` cells with no `undefined`
- [ ] **Step 2–5:** as Task 2. Commit `git commit -m "gold: watcher state, settings and sheet rows"`.

---

### Task 7: The 5-minute watch

**Files:** Create `gold/gas/watch.js`. Test: `gold/tests/gas-watch.test.mjs`.

**Interfaces:**
- Consumes:
  - Tasks 2–6, including `upcoming` from Task 3.
  - Engine:
    - `runSlowCycle(o)` (`o.ai = {news?:Vote, chart?:Vote, debate?:Debate}`) and `runFastCycle(o)` (result has `plan`, `gate`, `votes`, `factors`, `memoryEntries`, `trace`, `status`)
    - `slowDue(lastSlowAt, now, calendar, cfg)` and `isMarketOpen(t)`
    - `trackOutcome(plan, m5After, cfg)` and `pnlOf(t, cfg)` (uses `t.fillPrice`, `t.exitPrice`, `t.side`, `t.lots`)
    - `remember(mem, entry, cfg)`
- Produces:
  - `autoTrack(trades, m5, cfg) -> {trades, changed:string[]}`: for each trade with `pnl === null`, `kind !== 'unlogged'`, numeric `entry`, `sl` and `tp`:
    - Run `trackOutcome` with a market plan `{side, entryType:'market', entry, sl, tp1:tp, tp2:tp, createdAt: at, validUntil: Infinity}` over `m5`. Use only its `exitAt`/`exitPrice`; the fill is the user's own `entry`.
    - On sl/tp: `pnl = round2(pnlOf({side, lots, fillPrice: entry, exitPrice}, cfg))`, plus `exitAt`, `exitPrice` and `auto:true`. User-entered exits are never overwritten.
  - `runWatch(io, now, opts?:{forceSlow?:boolean}) -> {ran:boolean, state, messages, error?}`. One tick, inside `io.lock`, in order:
    1. Load state, settings, trades and `cfg`, and set `status.lastRunAt = now` (the app shows "ตัวเฝ้าเงียบมา X นาที" from it, spec §6.12). With `TWELVEDATA_KEY` missing: set `status.error` (Thai), save, return `ran:false`.
    2. Market gate: if `!isMarketOpen(now)` and the last bar is older than 15 min, set `status.closed = true`, run only `decideMessages` (day-end reminder), save, and return.
    3. Prices:
       - Size: `outputsize` = 5000 while `m5.length < cfg.warmupBars5m`, else 24.
       - Quota: respect the TD quota, and count each call.
       - On success: `mergeBars(…, 3600)`. On failure: set `td.lastError` and keep the old bars.
       - Status: compute `status.priceAgeMin` from the last bar's close.
    4. If no new closed bar since `lastFastAt` and not `forceSlow`: save and return `ran:false`.
    5. Calendar: refresh it when `fetchedAt` is older than 1 h (HTTP failure keeps the old events).
    6. Slow layer: when `forceSlow` or `slowDue(lastSlowAt, now, events, cfg)`, and `aiAllowed`, gather AI inputs in this order, stopping at the first failure:
       - news: `newsPrompt` over `upcoming(events, now, 24)` plus the RSS titles
       - chart: `io.chartPng({h1: last 120, h4: last 60})`. If it is null, the chart is skipped, not a failure.
       - debate: long, short, facilitator. The facilitator gets `state.view.text` when the view is from today's trading day, and `debate.viewReply` goes to `state.view.reply`.
       Then `runSlowCycle({…, ai})` with only the validated pieces. Store the frame, append a `frames` row, set `lastSlowAt`.
    7. Fast layer: `autoTrack` the trades (closed ids join `state.reflectQueue`), then `runFastCycle`. Then:
       - Store `plan`, `gate`, `votes` and `factors`.
       - Paper-track new A/B signals: dedupe `setup|side|grade` within `validUntil`, and store `votes` and `situation`.
       - Append a `signals` row for each new signal.
       - Remember `memoryEntries` for new signals, and append `memory` rows for them.
       - Reflect on closed trades (spec c-2 "หลังไม้ปิด"): while `aiAllowed`, take at most 2 ids from `reflectQueue`.
         - Call `reflectPrompt({trade, plan, gate, votes})`; the plan comes from paper by `planId`, else null.
         - `toLessons` → memory entry `{kind:'lesson', source:'ai', at: now, text, situation}` plus a `lessons` row.
         - Failure leaves the id queued; the nightly pass covers it with rules.
    8. `decideMessages` → `sendAll` (needs `TELEGRAM_TOKEN` and `TELEGRAM_CHAT_ID`, otherwise skipped with status) → `markSent`.
    9. Bookkeeping:
       - Merge the trace entries into `state.parts` (latest `at` and `summary` per part).
       - Append a `trace` row.
       - Save state, and the trades too when changed (the kv plus a `trades` tab upsert).
- [ ] **Step 1: Write the failing tests:** each uses `fakeIo` with synthetic up-trend bars served in Twelve Data JSON shape, `now` mid-session.
  - First tick fetches 5000, builds the frame (AI stubbed by an http fake that answers Gemini URLs with valid JSON) and records `parts` for slow and fast parts.
  - Second tick 5 min later fetches 24, does not re-run slow, and with no new bar returns `ran:false`.
  - Gemini 429 → frame `source:'rules'`, `ai.offlineUntil` set, and Gemini URLs are called exactly once in that tick.
  - A Gemini reply with `{"score":0.5,"confidence":0.9,"reason_th":"x","entry":1}` → the news vote has no `entry`, and plan prices equal the rule-only run.
  - Price HTTP 500 → no new plan, `status.priceAgeMin` increases, and after 20 min of failures one stale message.
  - Missing `TWELVEDATA_KEY` → `ran:false`, `status.error` mentions the key name, and 0 http calls.
  - `autoTrack` on a buy logged at the open of a bar whose low breaks SL → closed at the SL exit with negative pnl and `auto:true`; a trade with a user `exitPrice` is untouched.
  - The trade closed by `autoTrack` is reflected on the same tick: one Gemini reflection call, and a lesson in memory with `source:'ai'`.
  - With Gemini down, the id stays in `reflectQueue`.
  - A user view `{text:'วันนี้ทองน่าจะลง', at: now}` reaches the facilitator request body, and the fake's `viewReply` lands in `state.view.reply`.
  - `status.lastRunAt === now` after every tick, including `ran:false` ticks.
  - Every state write happens at lock depth 1.
- [ ] **Step 2–5:** as Task 2. Commit `git commit -m "gold: 5-minute watcher tick"`.

---

### Task 8: Nightly job, history and backfill

**Files:** Create `gold/gas/job.js`. Test: `gold/tests/gas-job.test.mjs`.

**Interfaces:**
- Consumes: engine `runNightly`, `metrics`, `dayStart`; Tasks 2, 4, 6.
- Produces:
  - `monthKey(t) -> 'h:YYYY-MM'` (UTC)
  - `appendHistory(io, bars)`: merges each month's bars into its kv key (dedupe by `t`).
  - `readHistory(io, from, to) -> Candle[]`
  - `runBackfill(io, now, pages=11) -> {added, calls, error}`: `backfillPages` → history plus `state.m5` (last 3600), honouring the TD quota.
  - `runNightlyJob(io, now, {startedAt}) -> {ran, tuned, lessons, error?}`. Inside the lock:
    1. Skip when `state.lastNightlyDay === dayStart(now)`.
    2. Append `state.m5` to history.
    3. When `aiAllowed`, call `reflectPrompt` (stats from `reflectDay`), validate with `toLessons`, and pass the result to `runNightly`.
    4. Tune one setup per night, round-robin over `SETUPS` by day number, with a 2-entry grid:
       - `slAtr ×0.8` and `slAtr ×1.25` of the current value
       - only when `now − startedAt < 120 s`
       - on the last 35 days of history
    5. Accepted params go to `state.tuned`.
    6. Write paper, weights, health and memory back, and empty `reflectQueue`: the day's reflection covers those trades.
    7. Append `outcomes` rows for newly resolved paper, a `lessons` row, a `weights` row, a `metrics` row and a `trace` row.
    8. Prune paper resolved more than 14 days ago.
    9. Set `lastNightlyDay`.
- [ ] **Step 1: Write the failing tests:**
  - `appendHistory` twice with overlapping bars → no duplicates across a month boundary
  - `runBackfill` with a fake 3-page http → history has the union and `io.sleep` was called between calls
  - `runNightlyJob`:
    - writes lessons (AI JSON when the fake answers, rules when Gemini 500), `lastNightlyDay`, and a `metrics` row
    - a second call the same day → `ran:false`
    - tuning skipped when `startedAt` is 3 min ago
- [ ] **Step 2–5:** as Task 2. Commit `git commit -m "gold: nightly job, history and backfill"`.

---

### Task 9: App API

**Files:** Create `gold/gas/api.js`, `gold/gas/selftest.js`. Test: `gold/tests/gas-api.test.mjs`.

**Interfaces:**
- Consumes:
  - Tasks 6–8.
  - Engine:
    - `checkManual({side, f, frame, brake, now, cfg})`: `f` = `state.factors`.
    - `reconcileDay({balance, prevBalance, loggedPnl, now, cfg})` → `{diff, unlogged|null}`.
    - `brakeState(trades, now, equity, cfg)`.
    - `applyFeedback(mem, {planId, at, action, reason, situation}, cfg)`.
    - `explainGate`.
- Produces:
  - `handleGet(params, io, now)` and `handlePost(body, io, now)`. Both return plain objects.
    - The glue turns them into JSON. Every response is `{ok:true, …}` or `{ok:false, error:<Thai>}`.
    - Auth: `key` must equal `APP_SECRET` (compared in constant time over equal-length strings). A missing `APP_SECRET` gives the error "ยังไม่ได้ตั้ง APP_SECRET — รัน setup".
  - GET `action`:
    - `ping` → `{hello:'gold-desk'}` (no auth needed)
    - `state` → `{now, status, brake, frame, plan, gate, votes, factors, view, signals (last 20 from paper incl. outcomes), trades (last 60 days), lessons (last 10 lesson memory entries), weights, health, parts, settings, cfg: {brake, grade, riskPct, brokerOffset}, ai:{offline, calls, lastError}, td:{calls, lastError}, telegram:{lastError}}`
    - `candles&from&to` → `{candles}` from history (≤ 40 000 bars)
  - POST `action`:
    - `trade` `{trade}`: validates and upserts. `kind` is on-plan|off-plan; on-plan needs a known `planId`. Numbers are finite and `id` is a string.
      - Mirrors the trade to the `trades` tab.
      - When the upsert gives a trade its first numeric `pnl`, its id joins `state.reflectQueue`.
    - `closeDay` `{balance}`: `reconcileDay` with `kv 'balance'` as `prevBalance` and the logged pnl since that balance → stores any unlogged trade, then stores the balance and sets `settings.equity = balance`.
    - `feedback` `{planId, action:'accept'|'skip', reason?}` → memory via `applyFeedback` with the plan's situation from paper.
    - `view` `{text}` (≤ 500 chars) → `state.view = {text, at: now, reply: null}` plus a feedback memory entry. The next slow layer answers it (Task 7 step 6).
    - `checkManual` `{side}` → `{gate, explanation, matchingPlan}`. `matchingPlan` is the current A/B plan with the same side, else null.
    - `settings` `{patch}` → `applySettings`, returning `{settings, rejected}`, then upserts `configRows` into the `config` tab.
    - `analyze` → `runWatch(io, now, {forceSlow:true})`, then the state view.
    - `secret` `{name, value}`: only `TWELVEDATA_KEY`, `GEMINI_KEY`, `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`. It writes the property and returns `{saved:name}` without ever echoing the value.
  - `selftest.js`:
    - `selfTestReport({props, td, gemini, telegram}) -> string[]`: Thai lines, ✅/❌ per check, naming each missing property.
    - `findChatId(updatesText) -> string|null`: the chat id of the most recent message.
- [ ] **Step 1: Write the failing tests:**
  - wrong key → `ok:false`, and the error does not contain the expected secret
  - `ping` without a key → ok
  - `state` shape keys are present, with no secret values anywhere in `JSON.stringify(response)`
  - `trade` with `kind:'on-plan'` and an unknown `planId` → error; a valid off-plan trade → stored and the brake in the next `state` counts it
  - a `trade` upsert that adds a `pnl` puts its id in `reflectQueue`
  - `view` stores the text and a feedback memory entry
  - `closeDay` with a gap of 50 → an `unlogged` trade with pnl −50 (or +50) is stored and equity updated
  - `checkManual` points at a matching plan
  - `secret` with name `APP_SECRET` → rejected
  - `selfTestReport` lists the 3 missing names
  - `findChatId` on an updates fixture
- [ ] **Step 2–5:** as Task 2. Commit `git commit -m "gold: app API and self-test report"`.

---

### Task 10: GAS glue, end-to-end test, install guide

**Files:**
- Modify: `gold/gas/entry.gs`
- Create: `gold/tests/helpers/fake-gas.mjs`, `gold/apps-script/README.md`
- Regenerate: `GoldDesk.gs`
- Test: `gold/tests/gas-e2e.test.mjs`

**Interfaces:**
- `entry.gs` (GAS only; the only file allowed to use GAS globals) defines:
  - `gasIo_()`:
    - props come from `PropertiesService.getScriptProperties()`
    - kv runs over tab `state`: one row per key, `json` split across columns, cached per execution
    - `log.append` / `log.upsert` create a tab with its `TABS` header when missing
    - `http` uses `UrlFetchApp.fetch(url, {method, headers, payload, contentType:'application/json', muteHttpExceptions:true})`
    - `sleep` = `Utilities.sleep`
    - `lock` uses `LockService.getScriptLock().waitLock(30000)` and releases in `finally`
  - `chartPng_(bars)`:
    - writes the bars to a hidden tab `chart`
    - builds or updates an embedded candlestick chart (`asCandlestickChart`) for h1, then h4
    - returns `Utilities.base64Encode(chart.getAs('image/png').getBytes())`
    - any exception → `null`, so in.chart falls back to rules
  - Global entry points:
    - `doGet(e)` / `doPost(e)` wrap `handleGet` / `handlePost` in `ContentService` JSON
    - `onWatch()` → `runWatch(gasIo_(), Date.now())`
    - `onNightly()` → `runNightlyJob(…, {startedAt: Date.now()})`
    - `setup()` does four things:
      1. creates every tab
      2. generates `APP_SECRET` (`Utilities.getUuid()` without dashes) when missing and logs it once
      3. replaces the triggers with `onWatch` every 5 minutes and `onNightly` daily at 05:00 Asia/Bangkok
      4. runs `runBackfill`
    - `selfTest()`:
      - calls Twelve Data (1 bar), Gemini (a tiny JSON prompt) and Telegram `getMe`
      - when `TELEGRAM_CHAT_ID` is missing, calls `getUpdates` with `findChatId` and stores the id
      - logs `selfTestReport`
- `fake-gas.mjs` exports `fakeGas({props, http})`, returning globals for `vm`:
  - `SpreadsheetApp` (in-memory sheets with `getSheetByName`, `insertSheet`, `getRange(r,c,nr,nc).getValues/setValues`, `getLastRow`, `appendRow`, `hideSheet`; charts throw)
  - `PropertiesService`, `UrlFetchApp` (delegates to `http`), `ContentService`, `LockService` (records acquire/release), `Utilities` (`sleep` no-op, `getUuid`, `base64Encode`), `ScriptApp` (records triggers), `Logger`
- `README.md` (Thai) walks a non-programmer through each step with exact menu names:
  1. new Sheet
  2. Extensions › Apps Script
  3. paste `GoldDesk.gs`
  4. Script Properties for the 3 keys
  5. run `setup`, approve permissions, copy the logged `APP_SECRET`
  6. Deploy › Web app (Execute as me, Anyone)
  7. Telegram: BotFather `/newbot`, send `/start` to the bot, run `selfTest`
  8. put the URL and secret into the app
  - It also covers what each ❌ in `selfTest` means and how to update (paste the new file, Deploy › Manage deployments › new version).
- [ ] **Step 1: Write the failing e2e test:** load `GoldDesk.gs` into `vm` with `fakeGas`.
  - The http fake serves synthetic bars as Twelve Data JSON (the 5000-bar page, then 24-bar pages), Gemini JSON replies, a Forex Factory fixture with a USD High event inside the day, RSS, and Telegram `ok`.
  - Run `setup()`, then `onWatch()` every 5 simulated minutes for one trading day, then `onNightly()`. `Date.now` is stubbed through the vm context.
  - Then `doGet({parameter:{key, action:'state'}})`. Assert:
    - `ok`
    - all 26 parts have `at > 0` in `parts`
    - at least one `frames` row exists, with source `ai`
    - every Telegram `sendMessage` text is unique per plan key
    - no request URL other than Telegram contains a key, and no Sheet cell contains any secret
    - every state write happened inside the lock
  - Also: `doPost` with a wrong key → `ok:false`; `chartPng_` throwing → frames still produced and `in.chart` falls back to rules.
- [ ] **Step 2: Run** `node --test gold/tests/gas-e2e.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** `entry.gs` and the README, then regenerate.
- [ ] **Step 4: Run** the full suite `node --test gold/tests/*.test.mjs` and `node --test tests/*.test.mjs`, then `node gold/tools/build-gas.mjs --check`. Expected: all PASS, exit 0.
- [ ] **Step 5: Commit** `git commit -m "gold: Apps Script glue, end-to-end test, install guide"`.

---

## After the last task

- Report the size of `GoldDesk.gs`. The user installs it by following `gold/apps-script/README.md`.
- Spec §8.2 (chart PNG on Apps Script) and §8.3 (Gemini quota) can only be confirmed inside the user's Apps Script with `selfTest` and the first day of `parts`. Ask the user to run `selfTest` after install. If `in.chart` shows rules-only, report that Visual Charts runs only while the app is open (Plan 3), as §8.2 allows.

## Execution notes (carried into Plan 3)

Decisions made while building this plan that the app (Plan 3) must follow:
- Call every keyed action by **POST** with a `text/plain` JSON body `{key, action, …}`. `state` and `candles` work by POST too. GET with `?key=` still works but puts `APP_SECRET` in a URL.
- `feedback` sends the user's choice as `act: 'accept' | 'skip'`. `action` is the API verb.
- `checkManual` always returns `explanation` lines. When every rule passes, the line says the trade still counts as off-plan.
- A trade posted with `exitPrice` and no `pnl` gets its pnl computed on the server (fill = the user's entry).
- The install guide (`gold/apps-script/README.md`) names these app labels: "URL ตัวเฝ้า", "รหัสลับ", "ทดสอบการเชื่อมต่อ", and the `slowEveryMin` setting "AI วิเคราะห์ภาพรวมทุก" (60 or 120 minutes).
- During an hourly AI tick the watcher holds the script lock for up to ~30 s. A request in that window may return "ระบบกำลังทำงานอีกงานอยู่ ลองใหม่อีกครั้งในอีกครู่". The app retries once, then shows the message.
- When `parts['in.chart']` shows rules only (chart PNG unavailable in Apps Script), the app's Visual Charts view is the place a chart image is read (spec §8.2).
