// b-3 Debate (rule stand-in). Plan 2's AI debate returns the same shape with source 'ai'.
export function debateStandIn(votes) {
  const longCase = [], shortCase = [];
  let net = 0;
  for (const v of votes) {
    if (v.score > 0.1) longCase.push(v.reason);
    if (v.score < -0.1) shortCase.push(v.reason);
    net += v.score * v.confidence;
  }
  const verdict = net > 0.15 ? 'long' : net < -0.15 ? 'short' : 'no-trade';
  return { verdict: verdict, longCase: longCase, shortCase: shortCase, source: 'rules' };
}
