// c-3 Reward: multiplicative weight update of each analyst from resolved (paper) signal outcomes.
function sign(x) { return x > 0 ? 1 : x < 0 ? -1 : 0; }

export function updateWeights(weights, records, cfg) {
  const rw = cfg.reward, w = {};
  for (const k of Object.keys(weights || {})) w[k] = weights[k];
  for (const rec of records || []) {
    const s = sign(rec.r);
    for (const v of rec.votes || []) {
      const cur = typeof w[v.agent] === 'number' ? w[v.agent] : 1;
      if (s === 0) { w[v.agent] = cur; continue; }
      const next = cur * Math.exp(rw.lr * s * v.score * v.confidence);
      w[v.agent] = Math.max(rw.min, Math.min(rw.max, next));
    }
  }
  return w;
}
