// The 26 parts of the agentic trading taxonomy (Hua et al. 2026, Fig. 2) and a trace of which ran.
export const PARTS = [
  'in.text', 'in.ohlcv', 'in.chart', 'in.kb', 'in.quant', 'in.backtest',
  'a1', 'a2', 'a3', 'a4', 'a5',
  'b1', 'b2', 'b3', 'b4', 'b5',
  'c1', 'c2', 'c3', 'c4', 'c5',
  'out.factors', 'out.signals', 'out.weights', 'out.orders', 'out.risk',
];

export const PART_LABELS = {
  'in.text': 'ข่าว/ปฏิทินเศรษฐกิจ (Textual Data)',
  'in.ohlcv': 'ราคาแท่งเทียน (Price/OHLCV)',
  'in.chart': 'อ่านภาพกราฟ (Visual Charts)',
  'in.kb': 'คลังความรู้/บันทึก (Retrieval/Knowledge Base)',
  'in.quant': 'indicator (Quant Tools)',
  'in.backtest': 'ทดสอบย้อนหลัง (Backtester/Simulator)',
  a1: 'ลำดับ Alpha→Portfolio→Trader (a-1 Sequential)',
  a2: 'วนจูนด้วย backtest (a-2 Iterative)',
  a3: 'ลำดับชั้น 4H→1H→15m→5m (a-3 Hierarchical)',
  a4: 'ตัววางแผนสั่งงาน (a-4 Orchestration)',
  a5: 'คุยกับผู้ใช้ (a-5 Human-collaboration)',
  b1: 'ส่งข้อความตรง (b-1 Direct)',
  b2: 'รวมคะแนนนักวิเคราะห์ (b-2 Aggregation)',
  b3: 'ดีเบต (b-3 Debate)',
  b4: 'คัดสัญญาณ (b-4 Selection)',
  b5: 'ด่านตรวจ/เบรก (b-5 Gating)',
  c1: 'ความจำ (c-1 Memory)',
  c2: 'ทบทวนตัวเอง (c-2 Reflection)',
  c3: 'ปรับน้ำหนักตามผล (c-3 Reward)',
  c4: 'วัดผลงาน (c-4 Performance)',
  c5: 'สภาพตลาด (c-5 Regime)',
  'out.factors': 'ค่า factor (Factors)',
  'out.signals': 'สัญญาณ (Trading Signals)',
  'out.weights': 'ทิศ+ขนาด lot (Portfolio Weights)',
  'out.orders': 'แผนออเดอร์ (Orders/Actions)',
  'out.risk': 'รายงานความเสี่ยง (Risk Reports)',
};

const KNOWN = {};
for (const p of PARTS) KNOWN[p] = true;

export function createTrace(now) {
  const entries = [];
  return {
    entries: entries,
    log: function (part, summary, data) {
      if (!KNOWN[part]) throw new Error('unknown part: ' + part);
      entries.push({ part: part, at: now, summary: summary, data: data });
    },
  };
}

export function coverage(entries) {
  const cov = {};
  for (const p of PARTS) cov[p] = 0;
  for (const e of entries) if (KNOWN[e.part]) cov[e.part]++;
  return cov;
}
