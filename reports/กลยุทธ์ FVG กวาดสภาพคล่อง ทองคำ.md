# Sweep+FVG ทองคำ: เขียนโค้ดได้ง่าย แต่พิสูจน์กำไรยาก

**คำตอบสั้น:** ท่า "กวาดสภาพคล่อง (liquidity sweep) → ราคาดีดกลับ → เกิด FVG → ราคาย่อกลับเข้า FVG → เข้าออเดอร์" แปลงเป็นกฎที่เขียนลง MQL5 ได้ครบทุกขั้น และมีโค้ดโอเพนซอร์สไลเซนส์ MIT ให้หยิบไปต่อยอดได้จริง เช่น ICT_Library_MQ5 และ FvgGold แต่**ยังไม่มีการทดสอบอิสระที่คิดต้นทุนจริงแล้วพบว่าท่านี้ทำกำไรได้** การทดสอบแบบกลไก (mechanical) ที่ใหญ่ที่สุดที่หาเจอมีราว 995,000 เทรดในตลาด FX พบว่าการเข้าที่ FVG ชนะเพียง **25.9%** ที่เป้า 2–3R ซึ่ง**แย่กว่าการสุ่มเข้า**เล็กน้อย ส่วนงานวิจัยแนววิชาการที่มีอยู่ชี้ว่า หลังโดน sweep ราคามักวิ่ง "ต่อไปทางเดิม" มากกว่าจะกลับตัวตามตำรา สำหรับแผน EA ของคุณมีปัญหาเชิงตัวเลขสองเรื่อง เรื่องแรก SL 500 จุด ($5 ของราคา) แคบกว่าโครงสร้างจริงของ sweep บน M15 ในปี 2026 ที่ ATR ของ M15 อยู่ราว $6–12 EA จึงต้อง "ข้าม" setup ที่จุดตัดขาดทุนตามโครงสร้างไกลเกิน $5 ไม่ใช่ยัด stop $5 เข้าไปกลางโครงสร้าง เรื่องที่สอง 0.1 lot บนบัญชี $150 หมายถึงเสียครั้งละราว $50 (หนึ่งในสามของพอร์ต) และใช้ leverage จริงราว 240–330 เท่า แพ้ติดกันสองครั้งพอร์ตก็แทบหมด ต้องชนะอย่างน้อยราว 35% แค่ให้คุ้มค่า spread ดังนั้นให้ใส่ sweep+FVG เป็น "ตัวกรอง" ใน EA พร้อมกฎข้ามที่เข้มงวด ทดสอบด้วย real ticks แล้วเดโมก่อน และควรพิจารณาลดเป็น 0.01 lot จนกว่าจะเห็นผลจริง

## ห้าขั้นที่แปลงเป็นโค้ดได้: sweep, MSS, FVG, รอย่อ, เข้า

ทุกแหล่งเห็นตรงกันแค่ "แกนกลาง" ของนิยาม ส่วนตัวเลขกรองต่าง ๆ ไม่มีค่ามาตรฐานจาก ICT เลย ต้องเลือกเองแล้วพิสูจน์ด้วย backtest ข้อนี้สำคัญมากสำหรับมือใหม่ เพราะตัวเลขที่เห็นในคลิปหรือบทความส่วนใหญ่เป็นค่าตั้งต้นของผู้เขียนคนนั้น ไม่ใช่กฎสากล

**FVG (Fair Value Gap) คือช่องว่างราคาจากแท่งเทียน 3 แท่ง** ฝั่งขาขึ้นเกิดเมื่อ high ของแท่งที่ 1 ต่ำกว่า low ของแท่งที่ 3 ฝั่งขาลงกลับกัน ไลบรารี Python `smartmoneyconcepts` ใช้นิยามนี้ตรง ๆ ([smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)) ส่วน LuxAlgo เพิ่มเงื่อนไขว่าแท่งกลางต้องปิดเลยขอบแท่งที่ 1 ไปด้วย ([TradingView LuxAlgo FVG](https://in.tradingview.com/script/jWY4Uiez-Fair-Value-Gap-LuxAlgo)) ใน EA ให้นับเฉพาะแท่งที่ปิดแล้ว ถ้าให้ bar[1] คือแท่งล่าสุดที่ปิดแล้ว FVG ขาขึ้นคือ `Low[1] > High[3]` และ `Close[2] > High[3]` โซนอยู่ระหว่าง `High[3]` (ขอบล่าง) ถึง `Low[1]` (ขอบบน) จุดกึ่งกลางของโซนเรียกว่า **CE (Consequent Encroachment)** ([innercircletrader.net](https://innercircletrader.net/tutorials/ict-consequent-encroachment/))

**แท่ง displacement คือแท่งกลางที่ "แรงจริง"** สคริปต์ FibAlgo ตั้งค่าเริ่มต้นว่าตัวแท่งต้อง ≥ 1.5 × ATR(14) และสัดส่วนตัวแท่งต่อความยาวทั้งแท่ง ≥ 65% ([TradingView FibAlgo](https://www.tradingview.com/script/9OYOAKNU-FibAlgo-ICT-Displacement/)) อีกสคริปต์ใช้เกณฑ์หลวมกว่าราว 0.7 × ATR ([SecondBell](https://www.tradingview.com/script/PsBN8tD2-Fair-Value-Gaps-Significant-Displacement/)) ส่วนขนาด FVG ขั้นต่ำที่สคริปต์ทั่วไปใช้คือ ≥ 0.15 × ATR ([รายการสคริปต์ FVG](https://in.tradingview.com/scripts/fvg/page-3/?script_type=indicators&script_access=all)) คู่มือ Silver Bullet ย้ำว่า FVG ที่เกิดจากแท่งเล็ก ๆ ซ้อนกันช้า ๆ ไม่นับ ([theinnercircletraders](https://www.theinnercircletraders.com/ict-silver-bullet-strategy/))

**Liquidity sweep คือไส้เทียนแทงทะลุระดับสำคัญแล้วปิดกลับเข้ามา** ระดับที่ใช้ได้แก่ swing/fractal ล่าสุด, PDH/PDL (high/low ของวันก่อน) หรือกรอบเอเชีย สคริปต์ชุมชนมีทั้งแบบนับแค่ไส้ และแบบต้องปิดกลับ มีการกำหนดความลึกขั้นต่ำ เช่น 0.2 ATR และกำหนดว่าต้องปิดกลับภายใน N แท่ง ([QuantAlgo Sweep Detector](https://www.tradingview.com/script/9HQHCV2q-Liquidity-Sweep-Detector-QuantAlgo/)) ข้อควรระวังคือฟังก์ชัน `liquidity()` ในไลบรารี smc นับ sweep จากไส้อย่างเดียว ไม่ต้องปิดกลับ ([smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)) ซึ่งหลวมกว่าที่ท่านี้ต้องการ

**ลำดับเหตุการณ์ตามแบบ Silver Bullet** ที่แหล่งรองสรุปตรงกันคือ เกิด sweep ก่อน จากนั้นแท่ง displacement ทำลาย swing ระยะสั้น (MSS) และทิ้ง FVG ไว้ แล้วจึงเข้าเมื่อราคาย่อกลับเข้า FVG แรกของขานั้น โดยตั้งเป้าที่สภาพคล่องฝั่งตรงข้าม หลายแหล่งย้ำว่า "FVG ที่ไม่มี sweep นำหน้าในช่วงเวลาเดียวกันไม่นับเป็น Silver Bullet" ([ictkillzone Silver Bullet](https://www.ictkillzone.com/ict-silver-bullet)) แต่ไม่มีเอกสารต้นทางของ ICT ที่ระบุจำนวนแท่งสูงสุดระหว่างแต่ละขั้น

ตารางนี้รวมค่าตั้งต้นสำหรับทองคำ M15 จากค่า default ของสคริปต์ข้างต้น ใช้เป็นจุดเริ่ม optimize ไม่ใช่คำตอบสุดท้าย

| ขั้น | กฎที่เขียนเป็นโค้ด (ฝั่ง Buy, ฝั่ง Sell กลับกัน) | ค่าตั้งต้นสำหรับ XAUUSD M15 |
|---|---|---|
| ระดับสภาพคล่อง | PDL, low ของกรอบเอเชีย หรือ fractal low ของ M15 ที่ยังไม่ถูกแตะ | fractal k = 2 (เท่ากับ iFractals), มองย้อน 20–96 แท่ง, กรอบเอเชีย 00:00–06:00 GMT |
| Sweep | `Low[s] < ระดับ − MinPen` แล้ว `Close` กลับขึ้นเหนือระดับ | MinPen 0–0.1 ATR (หรือ $0.30–0.50 เพื่อกัน noise จาก spread), ลึกไม่เกิน 1.0–1.5 ATR, ปิดกลับในแท่งเดียวกันหรือภายใน 2–3 แท่ง |
| MSS | ราคาปิดเหนือ fractal high ล่าสุดที่อยู่ก่อน sweep | ภายใน 3–8 แท่ง (≤ 2 ชม.) ถ้าทำ low ใหม่ต่ำกว่าไส้ sweep ก่อน ให้รีเซ็ต |
| FVG | FVG แรกในขาจาก sweep ถึง MSS, ผ่านตัวกรอง displacement | ช่องว่าง ≥ 0.15–0.25 ATR และ ≥ $0.80–1.00; ตัวแท่งกลาง ≥ 1.0–1.5 ATR, ตัวแท่ง/ความยาว ≥ 0.6 |
| รอย่อและเข้า | Buy limit ที่ขอบบนของ FVG หรือที่ CE | หมดอายุใน 4–16 แท่ง หรือเมื่อจบ kill zone; ยกเลิกถ้าแท่ง M15 ปิดต่ำกว่าขอบล่างของ FVG |
| ช่วงเวลารวม | sweep ถึงเข้าเทรดอยู่ใน session เดียวกัน | ไม่เกิน 12–16 แท่ง (3–4 ชม.) |

**Bias จาก H1/H4 ไม่มีอัลกอริทึมมาตรฐาน** ICT ถือว่าเป็นการตัดสินใจด้วยดุลพินิจ แต่องค์ประกอบที่พูดถึงซ้ำ ๆ แปลงเป็นคะแนนได้ องค์ประกอบแรกคือโครงสร้างตลาดบน HTF (ทิศ BOS/CHoCH) องค์ประกอบที่สองคือตำแหน่ง premium/discount ในกรอบราคา (เหนือหรือใต้ 50%) องค์ประกอบที่สามคือ draw on liquidity คือระดับ high/low ที่ยังไม่ถูกกวาดซึ่งราคากำลังวิ่งไปหา ([forexmt4systems dealing range](https://forexmt4systems.com/education/smart-money-concepts/ict-dealing-range/); [ictkillzone daily bias](https://www.ictkillzone.com/ict-daily-bias)) ตัวอย่างที่เป็นอัลกอริทึมจริงมีสคริปต์ JSONFX Daily Bias ซึ่งให้คะแนน premium/discount ร่วมกับดูว่า high/low ของวันก่อนฝั่งไหนยังไม่ถูกกวาด ([TradingView JSONFX](https://www.tradingview.com/script/Ek4r6nyT-JSONFX-Daily-Bias/)) ข้อเสนอที่เขียนโค้ดได้คือให้ ±1 คะแนนต่อปัจจัย ได้แก่ โครงสร้าง H4, โครงสร้าง H1, premium/discount และ draw on liquidity แล้วอนุญาตให้ Buy เมื่อคะแนน ≥ +2 และ Sell เมื่อ ≤ −2 น้ำหนักนี้เป็นข้อเสนอ ไม่ใช่มาตรฐานที่มีแหล่งอ้างอิง ต้องทดสอบเอง

**Kill zone นิยามตามเวลานิวยอร์ก** คือ London 02:00–05:00, NY AM 07:00–10:00 และ Silver Bullet 10:00–11:00 ([Equiti](https://www.equiti.com/sc-en/news/trading-ideas/ict-kill-zones-explained-why-london-and-new-york-sessions-matter-to-traders/); [ictkillzone](https://www.ictkillzone.com/ict-silver-bullet)) สหรัฐฯ ใช้เวลาออมแสงตั้งแต่อาทิตย์ที่สองของมีนาคมถึงอาทิตย์แรกของพฤศจิกายน ([LiteFinance](https://www.litefinance.org/blog/for-beginners/trading-strategies/ict-killzones/)) เวลา GMT และเวลาไทยจึงเลื่อนหนึ่งชั่วโมงตามฤดู ไลบรารี smc เขียนเวลา UTC ตายตัวไว้ ซึ่งถูกเฉพาะช่วงฤดูร้อน ([smc.py](https://raw.githubusercontent.com/joshyattridge/smart-money-concepts/master/smartmoneyconcepts/smc.py)) ตารางด้านล่างคำนวณจากนิยามเวลานิวยอร์ก

| ช่วง | ฤดูหนาว (ตอนนี้ ถึง 8 มี.ค. 2027) GMT / เวลาไทย | ฤดูร้อน GMT / เวลาไทย |
|---|---|---|
| London KZ | 07:00–10:00 / 14:00–17:00 | 06:00–09:00 / 13:00–16:00 |
| NY AM KZ | 12:00–15:00 / 19:00–22:00 | 11:00–14:00 / 18:00–21:00 |
| Silver Bullet | 15:00–16:00 / 22:00–23:00 | 14:00–15:00 / 21:00–22:00 |
| ข่าวสหรัฐฯ 08:30 ET (CPI, NFP) | 13:30 / 20:30 | 12:30 / 19:30 |

ใน EA ให้แปลงเวลาแท่งด้วย `TimeGMT()` หรือส่วนต่าง `TimeTradeServer() - TimeGMT()` เพราะเวลาเซิร์ฟเวอร์ของโบรกเกอร์แต่ละเจ้าไม่เท่ากัน

## ทองปี 2026 เหวี่ยงจนโครงสร้าง sweep มักกว้างเกิน $5

ทองคำปี 2025–2026 ผันผวนสูงกว่าอดีตมาก ช่วงราคาเฉลี่ยต่อวันของปี 2025 อยู่ที่ **$60.70** ([MQL5 blog](https://www.mql5.com/en/blogs/post/778649)) ช่วงกลางพฤศจิกายน 2026 มัธยฐานช่วงราคา 30 วันอยู่ที่ $76.19 ([MQL5 blog](https://www.mql5.com/en/blogs/post/781251)) และ ATR 14 วันเท่ากับ $75.82 เมื่อ 3 พ.ย. 2026 ([RM Intelligence](https://rmclub.org/research/gold-macro-report/2026-11-03)) ThinkMarkets ประเมิน daily ATR ไว้ราว $120 ([ThinkMarkets](https://www.thinkmarkets.com/en/trading-academy/commodities/gold-trading-strategy-2026/)) ข้อมูล ATR ของ M15 หายาก ค่าเดียวที่มีวันที่กำกับคือราว **$6.98** เมื่อกันยายน 2026 ([aimpatfx](https://www.aimpatfx.com/en/blog/scalping-oro-xauusd-horario-gestion-riesgo)) เมื่อลองย่อ daily ATR $75–120 ลงมาเป็นแท่ง 15 นาที (คูณราว 0.10) จะได้ราว $7.5–12 ต่อแท่ง สรุปได้ว่าช่วง kill zone **M15 ATR น่าจะอยู่ราว $6–12** ตัวเลขนี้เป็นการประเมิน ควรยืนยันเองด้วย `iATR(_Symbol, PERIOD_M15, 14)` บนข้อมูลของโบรกเกอร์คุณ ราคาทองปลายพฤศจิกายน 2026 เองก็ไม่ชัด แหล่งต่าง ๆ บอกตั้งแต่ราว $3,500 ถึง $5,000 ([FXEmpire](https://www.fxempire.com/forecasts/article/gold-xauusd-price-forecast-rebound-faces-3689-87-test-as-dollar-holds-firm-1648310); [TradingNews](https://www.tradingnews.com/news/gold-price-forecast-2026-xau-usd-defends-5k-usd))

ตัวเลขเหล่านี้ทำให้เกิดผลตามมาโดยตรง ถ้าแท่ง displacement ต้องยาว ≥ 1–1.5 ATR ตัวแท่งก็ยาวราว $8–12 แล้ว ระยะจากจุดเข้าที่ FVG ลงไปถึงปลายไส้ sweep บวก buffer จึงมักอยู่ราว **$8–20** ซึ่ง**เกิน $5 เกือบทุกครั้ง** stop $5 เท่ากับไม่ถึง 1 ATR ของ M15 ส่วนบล็อกเทรดทองแนะนำ stop อย่างน้อย 0.5 ATR และบางที่ใช้ 1.5 ATR ([scalping-algo](https://blog.scalping-algo.com/blog/gold-scalping-strategy); [fortraders](https://fortraders.com/blog/what-is-the-best-trading-timeframe-for-prop-challenges)) ในทางกลับกัน **TP $10 ทำได้จริง** เพราะเท่ากับราว 1–1.5 ATR และเล็กกว่าช่วงราคาปกติของ session London/NY ที่ $30 ขึ้นไป ([fxnx](https://fxnx.com/en/blog/xauusd-trading-hours-session-range-spread-cost-windows)) ปัญหาจึงอยู่ที่ stop ไม่ใช่ target

ทางออกที่ซื่อตรงคือ **ห้ามวาง stop $5 ไว้กลาง FVG** เพราะแค่ราคาย่อผ่าน CE ตามปกติก็โดนตัดแล้ว ให้ EA เช็กตามลำดับแทน ถ้าระยะจากจุดเข้าถึงปลายไส้ sweep (บวก buffer) ≤ $5 ให้เข้าได้ เพราะ stop อยู่นอกโครงสร้างจริง กรณีนี้จะเกิดน้อย ถ้าไม่ผ่านแต่ระยะถึงขอบไกลของ FVG ≤ $5 ก็พอรับได้ แต่อ่อนกว่า เพราะราคาอาจวิ่งลงไปถึงโซน sweep ได้ ถ้าไม่ผ่านทั้งคู่ให้**ข้ามวันนั้น** ทางเลือกนอกสเปกของคุณคือหา sweep/FVG บน M5 หรือ M1 ภายในโครงสร้าง M15 เพื่อให้ stop เชิงโครงสร้างพอดี $5 แต่นั่นคือกลยุทธ์ใหม่ที่ต้อง backtest แยก

## โค้ดที่หยิบมาใช้ได้จริง: MIT ใช้ได้, ระวังของปั๊มดาว

**ยังไม่มีโค้ดตัวไหนที่ "พิสูจน์แล้วว่าได้กำไร"** คำว่า "ใช้งานได้" ในส่วนนี้หมายถึงโค้ดมีจริง อ่านได้ ไลเซนส์ชัด และออกแบบให้ใช้แท่งที่ปิดแล้ว ไม่ได้หมายถึงทำเงินได้ ผู้วิจัยไม่ได้ compile หรือ backtest repo ใดในรอบนี้ และตัวเลขผลงานทุกตัวในส่วนนี้เป็นคำอ้างใน README

| โค้ด | ทำอะไร | ไลเซนส์ | ควรใช้อย่างไร |
|---|---|---|---|
| [xxvw/ICT_Library_MQ5](https://github.com/xxvw/ICT_Library_MQ5) (★111, อัปเดต ต.ค. 2026) | ไลบรารี MQL5 ครบ: swing, BOS/CHoCH, FVG, IFVG, liquidity, MSS, displacement, PDH/PDL, sessions; ตรวจจับ "จากแท่งที่ปิดแล้ว" และ export JSON ได้ | MIT | ใช้เป็นชั้นตรวจจับ (detection layer) หลัก |
| [rpanchyk/mt5-fvg-ind](https://github.com/rpanchyk/mt5-fvg-ind) และ [mt5-liquidity-sweep-ind](https://github.com/rpanchyk/mt5-liquidity-sweep-ind) | indicator FVG และ sweep แบบไฟล์เดียว | MIT | ตัวเลือกเล็ก อ่านตรวจง่าย เหมาะกับมือใหม่ |
| [foeed/FvgGold-EA](https://github.com/foeed/FvgGold-EA) (★69) | EA ทอง M15: ให้คะแนนคุณภาพ FVG 0–100, วาง limit ที่ขอบ FVG, SL หลังขอบไกล, TP 1.5R, kill zone London/NY, จำกัดขาดทุนรายวัน | MIT | ใช้เป็นโครงฝั่งส่งคำสั่งและคุมความเสี่ยง แล้วเติมเงื่อนไข sweep เพราะตัวมันเองไม่มี |
| [bywinds/mt5_smc](https://github.com/bywinds/mt5_smc) | EA รวม swing, BOS/CHoCH, OB, FVG, sweep เป็นคะแนน ใช้แท่งที่ปิดแล้ว มี spread filter และ margin check | Apache-2.0 | อ้างอิงการต่อ sweep → BOS → FVG (ต้องเก็บ NOTICE) |
| [rithsila/MT5-EA-Sniper-Strategy](https://github.com/rithsila/MT5-EA-Sniper-Strategy) | ลำดับ Sweep → BOS → FVG → OB → Entry ตรงกับท่านี้ที่สุด | README อ้าง MIT แต่ไม่มีไฟล์ LICENSE | ดูแนวคิดได้ อย่าคัดลอกโค้ด; อ้าง "100% Success Rate" โดยไม่มีรายงาน |
| [smartmoneyconcepts (Python)](https://github.com/joshyattridge/smart-money-concepts) (★2,287) | `fvg()`, `swing_highs_lows()`, `liquidity()`, `bos_choch()`, `sessions()` | MIT | ต้นแบบและวิเคราะห์ แต่**มี look-ahead ในตัว** ต้องเลื่อนสัญญาณก่อน backtest |
| MQL5 CodeBase [79079](https://www.mql5.com/en/code/79079), [78550](https://www.mql5.com/en/code/78550), [68951](https://www.mql5.com/en/code/68951) | FVG แบบปิดแท่ง/ไม่ repaint มี buffer ให้ EA อ่าน, และ EA sweep H4→M15 | ไม่ระบุไลเซนส์มาตรฐาน | ศึกษาและใช้ส่วนตัวได้ ถ้าจะขายให้เขียนใหม่ |
| บทความ MQL5 [23539](https://www.mql5.com/en/articles/23539), [18669](https://www.mql5.com/en/articles/18669), [14261](https://www.mql5.com/en/articles/14261), [22078](https://www.mql5.com/en/articles/22078) | สอนสร้าง FVG engine แบบ new-bar gate, FVG + MSS EA, ระบบคำนวณ lot | ตามเงื่อนไขเว็บ MQL5 | จุดเริ่มเรียนรู้ที่โปร่งใสที่สุด |

**กับดักใหญ่ที่สุดของโค้ด SMC คือ look-ahead** ในไลบรารี smc ฟังก์ชัน `fvg()` ติดป้าย FVG ไว้ที่แท่งกลางโดยใช้ low ของแท่งถัดไป ส่วน `swing_highs_lows()` ใช้หน้าต่างกึ่งกลางที่มองแท่ง "อนาคต" ถึง 50 แท่งตามค่าเริ่มต้น และ `Swept`/`MitigatedIndex` ก็หาจากการสแกนอนาคตเช่นกัน ([smc.py](https://github.com/joshyattridge/smart-money-concepts/blob/master/smartmoneyconcepts/smc.py)) ถ้าเอาไป backtest ตรง ๆ ผลจะดีเกินจริงมาก Pine script ที่ใช้ `ta.pivothigh` ก็มีปัญหาแบบเดียวกัน คือยืนยัน pivot ช้าไป N แท่งแต่วาดย้อนไปที่แท่งต้นทาง สำหรับ EA ให้ใช้เฉพาะ `shift >= 1` และรอ fractal ยืนยันครบ 2 แท่งทุกครั้ง

**เรื่องไลเซนส์** LuxAlgo ระบุว่า indicator ที่เผยแพร่ทั้งหมดใช้ CC BY-NC-SA 4.0 เอาไปเทรดบัญชีตัวเองได้ แต่ห้ามนำไปขายหรือรวมในสินค้าที่มีค่าใช้จ่าย ([LuxAlgo license](https://www.luxalgo.com/library/license/)) เงื่อนไขของ MQL5 CodeBase ให้สิทธิ์ MetaQuotes แต่ไม่ได้ให้ไลเซนส์โอเพนซอร์สมาตรฐานกับบุคคลที่สาม ([MQL5 forum](https://www.mql5.com/en/forum/397774/page6)) ถ้าคิดจะขาย EA ในอนาคต ทางที่ปลอดภัยคือเขียนนิยามเองหรือต่อยอดจากโค้ด MIT (ข้อนี้ไม่ใช่คำแนะนำทางกฎหมาย)

**ระวัง repo ปั๊มดาวและมัลแวร์** Check Point รายงานเมื่อมิถุนายน 2026 ว่ามีการปั๊มดาวและ fork บน GitHub เพื่อแจกมัลแวร์ขโมยคริปโตที่ปลอมเป็นเครื่องมือเทรด ([Help Net Security](https://www.helpnetsecurity.com/2026/06/19/fake-github-stars-crypto-stealing-malware/)) แคมเปญ FakeGit โตถึงราว 17,610 repo ภายในตุลาคม 2026 ([BleepingComputer](https://bleepingcomputer.com/news/security/fakegit-malware-campaign-returns-with-17-610-malicious-github-repos)) ในกลุ่ม EA ทอง SMC มี repo ที่เข้าข่ายน่าสงสัย เช่น [ajayprabhuraj/institutional-orderflow-mt5](https://github.com/ajayprabhuraj/institutional-orderflow-mt5) ที่ได้ ★131 แต่เป็นภาษา HTML ไม่มีไฟล์ .mq5 และมีปุ่ม Download พาออกไปเว็บอื่น กับ [yanstd888/institutional-smc-scalper-mt5](https://github.com/yanstd888/institutional-smc-scalper-mt5) ที่ได้ ★91 ทั้งที่มี commit อยู่วันเดียว ก่อนใช้ repo ใดให้เช็กว่ามีไฟล์ .mq5/.mqh จริง ไม่มีแค่ .ex5 หรือ zip มีไฟล์ LICENSE ที่ตรงกับ README มีประวัติ commit ยาวเกินไม่กี่วัน และไม่เรียก DLL หรือ WebRequest ที่คุณไม่เข้าใจ

## หลักฐานจริง: FVG ไม่ดีกว่าระดับสุ่ม และ sweep มักวิ่งต่อ

**ตัวเลข "FVG ถูกเติมเต็ม 70–99%" แทบไม่มีความหมาย** การทดสอบ S&P 500 รายวัน 26 ปีพบว่า FVG ขาขึ้นถูกเติมใน 20 วัน 69% แต่โซนสุ่มก็ถูกเติม 69% เท่ากัน ([TraderMarkus](https://tradermarkus.com/fair-value-gap/)) การทดสอบฟิวเจอร์ส 38,114 ครั้งที่จับคู่ FVG แต่ละอันกับระดับสุ่ม 10 ระดับ พบว่าราคากลับมาที่ FVG จริง 73.0% เทียบกับระดับสุ่ม 72.9% มีขอบเหนือเล็กน้อยแค่ช่วง 5–15 นาทีแรกแล้วก็หายไป ผู้เผยแพร่เป็นคนขาย indicator FVG เองด้วย ([Nordman Algorithms](https://www.nordman-algorithms.com/blog/do-fair-value-gaps-work/)) แปลว่าราคาย้อนกลับมาหาระดับใกล้ ๆ อยู่แล้ว ไม่ว่าตรงนั้นจะมี FVG หรือไม่

**การทดสอบเชิงกลไกที่ใหญ่ที่สุดได้ผลขาดทุนทุก setup** เว็บ FXBroker-Compass ทดสอบ 995,550 เทรดใน FX โดยใช้ spread จริงและเป้า 2–3 เท่าของ stop ทุก setup SMC ที่ถูกโฆษณาว่าชนะ 70–80% ขาดทุนสุทธิ การเข้าแบบย่อกลับเข้า FVG มี 161,978 เทรด **ชนะ 25.9%** จาก 310 ชุดค่าที่มีอย่างน้อย 80 เทรด **ไม่มีชุดไหนชนะเกิน 50%** และในชุดย่อย setup นี้ชนะ 28.8% ขณะที่การสุ่มเข้าด้วยจุดออกเดียวกันชนะ **31.9%** ([FXBroker-Compass](https://www.fxbroker-compass.com/en/blog/fx-order-block-fvg-liquidity-sweep-verification)) การทดสอบนี้ใกล้กับแผนคุณมาก เพราะ R:R 1:2 อยู่ในช่วงที่ทดสอบ ข้อควรระวังคือเห็นแค่ตารางสรุป และเจ้าของเว็บเป็นเว็บเปรียบเทียบโบรกเกอร์ ที่น่าสนใจคือในส่วนของทองคำ win rate ดูสูงขึ้นมากเมื่อยอมให้ TP ถูกชนในแท่งเดียวกับที่เข้า ผู้เขียนสรุปว่าเป็น artifact จากการประมวลผลแท่งเทียน ไม่ใช่ขอบเหนือจริง ([FXBroker-Compass](https://www.fxbroker-compass.com/en/blog/fx-order-block-fvg-liquidity-sweep-verification)) ข้อนี้คือคำเตือนตรง ๆ สำหรับการ backtest EA ทองของคุณ

**การทดสอบเฉพาะทองคำออกมาเท่าทุนถึงขาดทุน** FVG ตามตำราบนทอง 5 นาที ปี 2021–2026 จำนวน 66,676 เทรด ได้ −0.01R ต่อเทรดก่อนหักต้นทุน และ **−0.22R หลังหักต้นทุน** ([PuraVidaEdge](https://puravidaedge.com/blog/fair-value-gaps-backtested-honestly)) การทดสอบ 16 setup ยอดนิยมบนข้อมูลทอง 1 นาที 5 ปีพร้อมต้นทุนพบว่าส่วนใหญ่ขาดทุน และ**ขนาด stop คือตัวแปรหลัก** setup ที่ stop ราว $0.95 เสียให้ต้นทุนราว 0.53R ต่อเทรด ขณะที่ setup ที่ stop ราว $13 เสียแค่ราว 0.02R ข้อมูลชุดนี้เปิดให้ใช้แบบ CC BY 4.0 ([DEV Community](https://dev.to/apurv_kaushal_b6764a01ddb/we-backtested-16-popular-gold-trading-setups-with-costs-most-lost-money-4p4p); [GitHub](https://github.com/apurv-wicko/gold-strategy-tests)) ฝั่งผลบวกมีแต่ตัวเลขจากผู้ขาย เช่น FvgGold ที่ชนะ 45.3% จาก 64 เทรดในหกเดือน ซึ่งเป็นตัวอย่างเล็กเกินจะสรุปอะไรได้ ([FvgGold](https://github.com/foeed/FvgGold-EA)) ผู้วิจัยลองคำนวณกลับแล้วพบว่าตัวเลขของ FvgGold ดูไม่สอดคล้องกันเอง (ต้องเสี่ยงราว $570 ต่อเทรดที่ 0.01 lot จึงจะได้ผลตามที่อ้าง) ส่วน StatOasis มีข้อมูลเทรด sweep แค่ 9 เทรด ([StatOasis](https://statoasis.com/overfit/research/ict-backtest-what-survives))

**งานวิชาการชี้ว่า sweep มักนำไปสู่การวิ่งต่อ ไม่ใช่กลับตัว** ปรากฏการณ์ที่ ICT นำมาตั้งชื่อใหม่มีอยู่จริง Osler พบว่าคำสั่ง stop-loss กระจุกตัวอยู่ "เลย" ตัวเลขกลม ๆ ไปเล็กน้อย ([J. Finance 2003](https://econpapers.repec.org/RePEc:bla:jfinan:v:58:y:2003:i:5:p:1791-1819)) และเมื่อ stop ถูกชนเป็นชุดจะ**ขยายแนวโน้มต่อ**เป็น cascade ในกรอบหลายชั่วโมง ([NY Fed SR150](https://www.newyorkfed.org/medialibrary/media/research/staff_reports/sr150.pdf)) preprint ปี 2026 ที่ทดสอบกฎ ICT/SMC แบบเป็นระบบใน G10 FX สรุปว่า "ไม่พบหลักฐานว่าแนวคิด ICT/SMC ได้ผลตามที่สอน" ([SSRN 7430998](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7430998)) และบทสรุปจากแหล่งรองบอกว่าระดับที่ถูก sweep มักทำนาย**การวิ่งต่อ** ไม่ใช่การกลับตัว ([Quantzee](https://quantzee.com/smart-money-concepts-ict-trading-guide/)) งานนี้ยังไม่ผ่าน peer review และผู้วิจัยยังไม่เห็นตารางเต็ม งานเก่าอีกชิ้นพบว่ากำไรจากกฎเทคนิคง่าย ๆ ใน FX หายไปตั้งแต่ต้นทศวรรษ 1990 ([Neely, Weller & Ulrich 2009](https://econpapers.repec.org/RePEc:cup:jfinqa:v:44:y:2009:i:02:p:467-488_09)) สอดคล้องกับข้อสังเกตว่ากลยุทธ์ที่คนใช้กันแพร่หลายมักไม่เหลือขอบเหนือ

ฝั่งที่สนับสนุนท่านี้ก็มีเหตุผลที่ควรรับฟัง ผู้ใช้ ICT แย้งว่าการทดสอบเชิงกลไก "ไม่ใช่ ICT ตัวจริง" เพราะของจริงใช้ดุลพินิจและบริบท แต่ข้อแย้งนี้ทำให้ทฤษฎีพิสูจน์ไม่ได้ว่าผิด และ EA ของคุณก็เป็นระบบเชิงกลไกอยู่แล้ว ผลทดสอบเชิงกลไกจึงตรงกับสิ่งที่คุณกำลังสร้างที่สุด ผู้ก่อตั้ง ICT ไม่เคยมีผลงานที่ผ่านการตรวจสอบโดยบุคคลที่สาม ([CompleteTradersEdge](https://completetradersedge.com/michael-j-huddleston-ict-inner-circle-trader/)) ภาพกว้างของเทรดเดอร์รายย่อยก็ไม่สวย ESMA พบว่าบัญชี CFD รายย่อยขาดทุน 74–89% ([ZeroToInvest](https://zerotoinvest.com/en/reality-check/cfd-loss-rates/)) และในกลุ่มคนที่เดย์เทรดฟิวเจอร์สหุ้นบราซิลต่อเนื่องเกิน 300 วัน **97% ขาดทุน** โดยไม่พบหลักฐานว่าพัฒนาฝีมือขึ้น ([Chague et al.](https://ideas.repec.org/p/fgv/eesptd/525.html))

## สิ่งที่ต้องใส่ใน EA ของคุณ: กฎข้าม, stop $5 และ margin

**ข้อแรก: เช็กก่อนว่า "500 จุด" ของคุณเท่ากับเงินเท่าไร** บนโบรกเกอร์ที่ราคาทองมีทศนิยม 2 ตำแหน่ง (`_Point` = 0.01) 500 จุดเท่ากับราคาขยับ $5 สัญญามาตรฐาน 1 lot = 100 ออนซ์ ดังนั้น 0.1 lot = 10 ออนซ์ แพ้หนึ่งครั้ง**เสียเงินราว $50 ไม่ใช่ $5** และชนะหนึ่งครั้งได้ราว $100 ส่วนโบรกเกอร์ที่มีทศนิยม 3 ตำแหน่ง (`_Point` = 0.001) 500 จุดเท่ากับราคาขยับแค่ $0.50 ซึ่งพอ ๆ กับ spread และใช้เทรดไม่ได้จริง ใน EA จึงควรกำหนด SL/TP เป็นระยะราคา (`5.0`, `10.0`) แล้วอ่าน `SYMBOL_DIGITS` และ `SYMBOL_TRADE_CONTRACT_SIZE` จากโบรกเกอร์ ไม่ควรฮาร์ดโค้ดเป็นจำนวนจุด

**ข้อสอง: margin และ leverage** 0.1 lot ที่ราคาทอง $3,600–5,000 มีมูลค่าสัญญา $36,000–50,000 บนบัญชี $150 คิดเป็น leverage จริงราว **240–330 เท่า** margin ที่ต้องใช้จึงราว $72–100 ที่ 1:500 ราว $360–500 ที่ 1:100 (เปิดไม่ได้) และราว $1,800–2,500 ที่ 1:20 ซึ่งเป็นเพดานของ ESMA สำหรับทอง ([ESMA](https://www.esma.europa.eu/press-news/esma-news/esma-adopts-final-product-intervention-measures-cfds-and-binary-options)) แปลว่าต้องใช้โบรกเกอร์ที่ให้ราว 1:300 ขึ้นไป ซึ่งมักเป็นนิติบุคคลนอกเขตกำกับเข้ม การคุ้มครองยอดติดลบ (negative balance protection) จึงเป็นแค่นโยบายของโบรกเกอร์ ไม่ใช่ข้อบังคับ ลองดูตัวอย่างที่ 1:500 margin ราว $80 แพ้ครั้งแรก equity เหลือราว $97 แพ้ครั้งที่สองเหลือราว $44 margin level ราว 55% ก็ชิด stop-out ที่ 50% แล้ว ใน EA ให้เรียก `OrderCalcMargin()` แล้วเทียบกับ `ACCOUNT_MARGIN_FREE` ก่อนส่งคำสั่งทุกครั้ง ถ้า margin เกินครึ่งหนึ่งของ free margin ให้ข้าม

**ข้อสาม: คณิตศาสตร์ของความเสี่ยงล้างพอร์ต** spread ทองปกติราว $0.20–0.55 ต่อออนซ์ และกว้างถึง $0.80–3.00 ตอนข่าว NFP/CPI/FOMC ([GoldenViperEA](https://goldenviperea.com/blog/gold-trading/xauusd-slippage-and-spreads)) ถ้าคิด spread $0.30 (เท่ากับ $3 ต่อเทรดที่ 0.1 lot) ชนะจะได้สุทธิ $97 แพ้จะเสียสุทธิ $53 จุดคุ้มทุนคือชนะ **35.3%** (ถ้า spread $0.50 จุดคุ้มทุนคือ 36.7%) ผู้วิจัยคำนวณความน่าจะเป็นที่พอร์ตจะหมดด้วยแบบจำลอง dynamic programming และตรวจซ้ำด้วย Monte Carlo โดยสมมติ 1 เทรดต่อวัน lot คงที่ และผลแต่ละเทรดเป็นอิสระต่อกัน ผลอยู่ในตารางนี้

| Win rate | ความน่าจะเป็นพอร์ตหมดใน 60 วันเทรด | ความน่าจะเป็นพอร์ตหมดใน 250 วันเทรด | ความหมาย |
|---|---|---|---|
| 26–29% (ผลทดสอบ FVG เชิงกลไก) | 96–99% | เกือบแน่นอน | ระดับที่หลักฐานบอกว่าน่าจะเป็น |
| 35% | 84.7% | 92.9% | แค่เท่าทุน |
| 40% | 69.3% | 73.4% | มีกำไรคาดหวังแต่ยังเสี่ยงหมดสูง |
| 50% | 39.6% | 39.7% | ยังไม่มีการทดสอบอิสระชิ้นใดเคยเห็นระดับนี้ |

ประเด็นสำคัญคือ **R:R 1:2 ไม่ใช่ปัญหา ขนาด lot ต่างหากที่เป็นปัญหา** เมื่อแต่ละครั้งที่แพ้กินพอร์ตไป 33–37% ต่อให้ระบบมีขอบเหนือจริงก็ยังเสี่ยงหมดพอร์ตเร็ว ถ้าลดเป็น **0.01 lot** stop $5 จะเสียเงินแค่ $5 (3.3% ของพอร์ต) และ margin ลดเหลือหนึ่งในสิบ ระบบจะมีเวลาพิสูจน์ตัวเองโดยไม่ล้างพอร์ตตั้งแต่สัปดาห์แรก ทางนี้ขัดกับสเปก "0.1 lot คงที่" ของคุณ แต่เป็นทางเดียวที่ทำให้ตัวเลขความเสี่ยงอยู่ในระดับที่รับได้

**ข้อสี่: กฎข้ามที่ควรเขียนลงโค้ด** เมื่อรวมทุกส่วนข้างต้น โครง EA ควรเป็นแบบนี้ (ฝั่ง Buy ส่วนฝั่ง Sell กลับด้าน)

```text
ทุกครั้งที่แท่ง M15 ปิด (ใช้ shift >= 1 เท่านั้น):
  ถ้าวันนี้เทรดไปแล้ว 1 ครั้ง                           -> หยุด
  ถ้าไม่อยู่ใน kill zone London/NY (แปลงจาก TimeGMT)     -> หยุด
  ถ้ามีข่าวแดงสหรัฐฯ ภายใน ±30 นาที                       -> หยุด
  ถ้า spread ปัจจุบัน > $0.40                              -> หยุด
  ถ้า ATR(14, M15) > $10                                   -> หยุด  (stop $5 จะเหลือ < 0.5 ATR)
  bias = คะแนน H4 + H1 + premium/discount + draw on liquidity
  ถ้า bias < +2                                            -> ไม่เปิด Buy

  WAIT_SWEEP   : low แทงใต้ PDL / low กรอบเอเชีย / fractal low แล้วปิดกลับ
  WAIT_MSS     : close > fractal high ก่อนหน้า ภายใน 3-8 แท่ง
  FIND_FVG     : FVG แรกในขานั้น ผ่านตัวกรอง displacement และขนาด
  CHECK_STOP   : entry = ขอบบน FVG (หรือ CE)
                 ถ้า entry - (ไส้ sweep - buffer) <= $5   -> ผ่าน
                 ถ้าไม่ผ่าน แต่ entry - (ขอบล่าง FVG - buffer) <= $5 -> ผ่าน (เกรดรอง)
                 ไม่ผ่านทั้งคู่                             -> ข้ามวันนี้
  CHECK_TARGET : สภาพคล่องฝั่งตรงข้ามต้องอยู่ห่าง >= $10   ไม่งั้นข้าม
  CHECK_MARGIN : OrderCalcMargin(0.1 lot) <= 50% ของ free margin  ไม่งั้นข้าม
  วาง Buy Limit, SL = entry - 5.0, TP = entry + 10.0
  ยกเลิกถ้า 4-16 แท่งผ่านไป / จบ kill zone / แท่งปิดใต้ขอบล่าง FVG / ราคาวิ่งถึง TP ก่อนเติม
```

ตอนทดสอบ ให้ใช้ Strategy Tester โหมด "Every tick based on real ticks" ใช้ spread จริงของโบรกเกอร์ และห้ามนับ TP ที่ถูกชนในแท่งเดียวกับที่เข้า ให้แบ่งข้อมูลเป็นช่วง optimize กับช่วงทดสอบที่ไม่เคยแตะ (out-of-sample) แล้วรันเดโมอย่างน้อยหลายสัปดาห์ เพราะ EA เทรดวันละครั้งต้องใช้หลายเดือนกว่าจะได้ตัวอย่างพอจะสรุป ทางลัดสำหรับตรวจความถูกต้องคือรัน EA export snapshot ของ ICT_Library_MQ5 แล้วเทียบกับผลของ `smartmoneyconcepts` ใน Python ที่เลื่อนสัญญาณให้ไม่มี look-ahead แล้ว ถ้าสองฝั่งไม่ตรงกัน แปลว่านิยามในโค้ดตัวใดตัวหนึ่งผิด

## Conclusion

สิ่งที่ข้อมูลชุดนี้เปลี่ยนไปคือคำถามหลักไม่ใช่ "หา FVG ที่ดีที่สุดอย่างไร" แต่เป็น "setup ที่เหลือหลังกรองแล้วชนะเกิน 35% หรือไม่" เมื่อใส่ stop $5 ลงในตลาดทองที่ M15 ATR ราว $6–12 กฎข้ามจะตัด setup ส่วนใหญ่ทิ้งไป EA จึงน่าจะเทรดได้ไม่กี่ครั้งต่อสัปดาห์ ซึ่งดีต่อวินัย แต่ทำให้ต้องรอนานกว่าจะรู้ว่าระบบมีขอบเหนือหรือไม่ และหลักฐานเท่าที่มีชี้ไปทางว่าไม่มี โดยเฉพาะข้อค้นพบว่า sweep มักนำไปสู่การวิ่งต่อ ซึ่งแย้งกับแกนกลางของท่านี้โดยตรง สิ่งที่ควรทดสอบควบคู่ไปด้วยจึงเป็นเวอร์ชัน "กลับด้าน" คือเข้าตามทิศของ sweep แทนการสวนทาง

เส้นทางที่คุ้มค่าที่สุดสำหรับบัญชี $150 คือมอง EA เวอร์ชันแรกเป็น**เครื่องมือเก็บข้อมูล** ไม่ใช่เครื่องทำเงิน ต่อยอดจากโค้ด MIT ใส่กฎข้ามทั้งหมด รันด้วย 0.01 lot หรือบนเดโม แล้วบันทึกทุก setup ที่ถูกข้ามและเหตุผลที่ข้าม เมื่อมีตัวอย่างหลายร้อยครั้งพร้อม spread จริงของโบรกเกอร์คุณแล้ว ตัวเลขนั้นจะตอบได้ดีกว่ารายงานฉบับนี้ ว่าควรขยับขึ้น 0.1 lot หรือควรเลิกใช้ท่านี้
