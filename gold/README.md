# Gold Desk — สมองวิเคราะห์ XAUUSD

Gold Desk เป็นผู้ช่วยวิเคราะห์ทองคำ (XAUUSD) สำหรับคนเดียว แอปวิเคราะห์และวางแผนให้ ส่วนการกดออเดอร์ทำเองใน MT4/MT5
ระบบสร้างตาม taxonomy ของระบบเทรดแบบ agent (Hua et al., 2026) ครบ 26 ส่วน และมี **เบรก** ช่วยกันการเทรดถี่เกินไป
(จำกัดจำนวนไม้ พักหลังแพ้ ล็อกเมื่อขาดทุนถึงเพดาน งดเทรดช่วงข่าว ไม่สวนเทรนด์ 4H)

โฟลเดอร์นี้เป็น **แผนที่ 1 จาก 3: เอนจิน + backtest** เขียนด้วย JavaScript ล้วน ไม่มี dependency และไม่ต่อเน็ต
- แผนที่ 2: Apps Script (ดึงราคา ข่าว AI แจ้งเตือน Telegram เก็บลง Google Sheet)
- แผนที่ 3: หน้าจอแอปมือถือ (PWA)

ดีไซน์: `docs/superpowers/specs/2026-12-13-gold-desk-design.md` · แผน: `docs/superpowers/plans/2026-12-13-gold-desk-engine.md`

## รันเทสต์

```bash
node --test gold/tests/*.test.mjs
```

ต้องใช้ Node 22 ขึ้นไป

## รัน backtest

```bash
# ข้อมูลจำลอง (ทดสอบ ~60 วัน + warmup 15 วัน)
node gold/tools/backtest-cli.mjs --synthetic --days 60 --seed 1

# ข้อมูลจริงจากไฟล์ CSV แท่ง 5 นาที (ราคา bid, เวลา UTC)
node gold/tools/backtest-cli.mjs --csv path/to/xauusd_5m.csv

# เทียบผลเมื่อปิดส่วนต่างๆ (ablation)
node gold/tools/backtest-cli.mjs --synthetic --days 60 --seed 1 --ablation
```

ไฟล์ CSV ต้องมีหัวคอลัมน์ `time,open,high,low,close` (มี `volume` ได้ เรียงคอลัมน์แบบไหนก็ได้)
`time` เป็น ISO เช่น `2026-06-01T00:05:00Z` (ถ้าไม่ใส่โซนเวลาจะถือเป็น UTC) หรือ epoch วินาที/มิลลิวินาที
ต้องมีมากกว่า 3,000 แท่ง (ใช้ warmup indicator)

CLI แสดงผล:
- ผลลัพธ์: จำนวนไม้, % ชนะ, expectancy, drawdown, profit factor
- จำนวนสัญญาณแต่ละเกรด
- ผลการจูน 1 รอบ
- สมมติฐาน
- ตาราง 26 ส่วนที่ทำงาน
- ผล ablation (ถ้าใส่ `--ablation`)

## แผนที่ 26 ส่วน → โมดูล

| ส่วน | ความหมาย | โมดูลใน `gold/engine/` |
|---|---|---|
| in.text | ข่าว/ปฏิทินเศรษฐกิจ | `analysts.js` (newsStandIn), `frame.js` (ช่วงงดเทรด) |
| in.ohlcv | ราคาแท่งเทียน | `candles.js` |
| in.chart | อ่านภาพกราฟ | `analysts.js` (chartStandIn) |
| in.kb | คลังความรู้/บันทึก | `memory.js` (recallSimilar), `analysts.js` (kbAnalyst) |
| in.quant | indicator | `indicators.js`, `factors.js` |
| in.backtest | ทดสอบย้อนหลัง | `backtest.js` |
| a1 | ลำดับ Alpha→Portfolio→Trader | `cycle.js` (runFastCycle) |
| a2 | วนจูนด้วย backtest | `tune.js` |
| a3 | ลำดับชั้น 4H→1H→15m→5m | `frame.js`, `cycle.js` |
| a4 | ตัววางแผนสั่งงาน | `planner.js` |
| a5 | คุยกับผู้ใช้ | `human.js` |
| b1 | ส่งข้อความตรง | `bus.js` |
| b2 | รวมคะแนนนักวิเคราะห์ | `aggregate.js` |
| b3 | ดีเบต | `debate.js` |
| b4 | คัดสัญญาณ | `select.js` |
| b5 | ด่านตรวจ/เบรก | `gate.js`, `brake.js` |
| c1 | ความจำ | `memory.js` |
| c2 | ทบทวนตัวเอง | `reflect.js` |
| c3 | ปรับน้ำหนักตามผล | `reward.js` |
| c4 | วัดผลงาน | `performance.js` |
| c5 | สภาพตลาด | `regime.js` |
| out.factors | ค่า factor | `factors.js` |
| out.signals | สัญญาณเกรด A/B/C | `select.js` (gradeOf) |
| out.weights | ทิศ + ขนาด lot | `sizing.js` |
| out.orders | แผนออเดอร์ | `setups.js`, `outcome.js` |
| out.risk | รายงานความเสี่ยง | `brake.js`, `nightly.js` |

ระบบมี 3 จังหวะ:
- **รอบภาพใหญ่** (`runSlowCycle`) ทุกชั่วโมงและรอบข่าว
- **รอบหาจุดเข้า** (`runFastCycle`) ทุกแท่ง 5 นาที
- **รอบกลางคืน** (`runNightly`) หลังตัดวันตอน 05:00 น. เวลาไทย

## ข้อควรรู้

- **ผล backtest ไม่ใช่การรับประกันกำไร** ตลาดจริงต่างจากอดีตและข้อมูลจำลองได้เสมอ
- ส่วนที่ในระบบจริงใช้ AI (อ่านข่าว อ่านกราฟ ดีเบต ทบทวนตัวเอง) **ใช้กฎแทนใน backtest** ผลจึงไม่ได้วัดฝีมือของ AI
- backtest สมมติว่าผู้ใช้เข้าทุกสัญญาณเกรด A ที่ผ่านด่านตรวจ และคิดต้นทุน spread 0.30 + slippage 0.10
- AI กำหนดได้แค่ความเห็น ทิศทาง หรือการคัดค้านเท่านั้น ราคาเข้า SL TP และ lot มาจากการคำนวณของเอนจินเสมอ
- เวลาตลาดยึดนิวยอร์ก (เปิดอาทิตย์ 18:00 ปิดศุกร์ 17:00 พักทุกวัน 17:00–18:00 ET) จึงเลื่อนตามเวลาออมแสงของสหรัฐเอง ส่วนช่วง session เอเชีย/ลอนดอน/นิวยอร์กยังใช้ชั่วโมง UTC คงที่
- แท่งราคานอกเวลาตลาด (ฟีดอย่าง Twelve Data เติมแท่งราคานิ่งไว้) ถูกตัดทิ้งตอนอ่าน CSV
