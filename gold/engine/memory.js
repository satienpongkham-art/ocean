// c-1 Memory: store decisions/observations, recall similar situations.
export function remember(mem, entry, cfg) {
  const out = (mem || []).concat([entry]);
  const cap = cfg && cfg.memoryCap ? cfg.memoryCap : 2000;
  return out.length > cap ? out.slice(out.length - cap) : out;
}

function similarity(s, q) {
  if (!s || !q) return 0;
  return (s.regime === q.regime ? 2 : 0) + (q.setup && s.setup === q.setup ? 2 : 0)
    + (q.side && s.side === q.side ? 1 : 0) + (s.session === q.session ? 1 : 0);
}

export function recallSimilar(mem, situation, k) {
  k = k || 5;
  return (mem || []).map(function (m) { return { m: m, s: similarity(m.situation, situation) }; })
    .filter(function (x) { return x.s >= 2; })
    .sort(function (a, b) { return b.s - a.s || b.m.at - a.m.at; })
    .slice(0, k)
    .map(function (x) { return x.m; });
}
