// b-2 Aggregation: weighted vote of the analysts.
export function aggregate(votes, weights) {
  let num = 0, den = 0, wsum = 0;
  const breakdown = [];
  for (const v of votes) {
    const w = weights && typeof weights[v.agent] === 'number' ? weights[v.agent] : 1;
    num += w * v.confidence * v.score;
    den += w * v.confidence;
    wsum += w;
    breakdown.push({ agent: v.agent, w: w, contribution: w * v.confidence * v.score });
  }
  return { score: den ? num / den : 0, confidence: wsum ? den / wsum : 0, breakdown: breakdown };
}
