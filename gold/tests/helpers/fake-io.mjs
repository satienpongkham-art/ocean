// In-memory Io for module tests. kv round-trips through toCells/fromCells so chunking is exercised.
import { toCells, fromCells } from '../../gas/store.js';

export function fakeIo(opts) {
  opts = opts || {};
  const props = Object.assign({}, opts.props || {});
  const cells = {};
  const tabs = {};
  const upserts = {};
  const calls = [];
  const sleeps = [];
  const kvWrites = [];
  let depth = 0, maxDepth = 0;
  const queue = Array.isArray(opts.responses) ? opts.responses.slice() : null;
  const io = {
    props: {
      get(name) { return Object.prototype.hasOwnProperty.call(props, name) ? props[name] : null; },
      set(name, value) { props[name] = value; },
    },
    kv: {
      get(key) { return cells[key] ? fromCells(cells[key]) : null; },
      set(key, value) { kvWrites.push({ key, depth }); cells[key] = toCells(value); },
    },
    log: {
      append(tab, rows) { (tabs[tab] = tabs[tab] || []).push(...rows); },
      upsert(tab, id, row) { (upserts[tab] = upserts[tab] || {})[id] = row; },
    },
    http: {
      fetch(url, o) {
        calls.push({ url, opts: o || {} });
        if (typeof opts.responses === 'function') return opts.responses(url, o || {});
        const a = queue && queue.shift();
        return a || { code: 500, text: '' };
      },
    },
    chartPng() { return opts.chartPng === undefined ? 'iVBORw0KGgo=' : opts.chartPng; },
    sleep(ms) { sleeps.push(ms); },
    lock(fn) { depth++; maxDepth = Math.max(maxDepth, depth); try { return fn(); } finally { depth--; } },
  };
  io.t = { props, cells, tabs, upserts, calls, sleeps, kvWrites, get maxDepth() { return maxDepth; } };
  return io;
}
