// b-4 Selection and grading.
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

export function scoreCandidate(cand, agg) {
  const dir = cand.side === 'buy' ? 1 : -1;
  return clamp(0.5 * cand.strength + 0.5 * Math.max(0, dir * agg.score), 0, 1);
}

export function selectTop(cands, agg, k) {
  return cands.map(function (c, i) { return { cand: c, score: scoreCandidate(c, agg), i: i }; })
    .sort(function (a, b) { return b.score - a.score || a.i - b.i; })
    .slice(0, k)
    .map(function (x) { return { cand: x.cand, score: x.score }; });
}

export function gradeOf(score, gateApproved, frameAligned, cfg) {
  if (!gateApproved) return 'C';
  if (score >= cfg.grade.a && frameAligned) return 'A';
  if (score >= cfg.grade.b) return 'B';
  return 'C';
}
