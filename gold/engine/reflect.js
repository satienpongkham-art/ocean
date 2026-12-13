// c-2 Reflection (rule stand-in). Plan 2's AI reflection replaces `lessons`, same shape.
function fmt(x) {
  const s = Math.abs(x).toFixed(2);
  return (x < 0 ? '−$' : '+$') + s;
}

export function reflectDay(o) {
  const res = { onPlan: { n: 0, pnl: 0 }, offPlan: { n: 0, pnl: 0 }, unlogged: { n: 0, pnl: 0 }, paperA: { n: 0, sumR: 0 } };
  const key = { 'on-plan': 'onPlan', 'off-plan': 'offPlan', unlogged: 'unlogged' };
  for (const t of o.trades || []) {
    const at = t.kind === 'unlogged' ? t.at : t.exitAt;
    if (t.pnl === null || at === null || at < o.from || at >= o.to) continue;
    const b = res[key[t.kind]];
    b.n++; b.pnl = Math.round((b.pnl + t.pnl) * 100) / 100;
  }
  for (const p of o.paper || []) {
    const oc = p.outcome;
    if (p.plan.grade !== 'A' || !oc || typeof oc.r !== 'number' || oc.exitAt === null || oc.exitAt < o.from || oc.exitAt >= o.to) continue;
    res.paperA.n++; res.paperA.sumR = Math.round((res.paperA.sumR + oc.r) * 1000) / 1000;
  }
  const lessons = [];
  if (res.offPlan.n > 0) lessons.push('ไม้นอกแผน ' + res.offPlan.n + ' ไม้ รวม ' + fmt(res.offPlan.pnl));
  if (res.offPlan.n > 0 && res.onPlan.pnl > res.offPlan.pnl) lessons.push('ไม้ตามแผนทำได้ดีกว่าไม้นอกแผน');
  if (res.unlogged.n > 0) lessons.push('มีไม้ที่ไม่ได้บันทึก ' + fmt(res.unlogged.pnl));
  lessons.push('สัญญาณเกรด A วันนี้ ' + res.paperA.n + ' ครั้ง รวม ' + res.paperA.sumR.toFixed(1) + 'R');
  return { onPlan: res.onPlan, offPlan: res.offPlan, unlogged: res.unlogged, paperA: res.paperA, lessons: lessons, source: 'rules' };
}
