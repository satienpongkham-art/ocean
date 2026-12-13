// สร้างไฟล์ Apps Script ไฟล์เดียวจาก gold/engine + gold/gas
// ใช้: node gold/tools/build-gas.mjs            → เขียน gold/apps-script/GoldDesk.gs
//      node gold/tools/build-gas.mjs --check    → exit 1 ถ้าไฟล์ที่ commit ไว้ไม่ตรงกับต้นฉบับ
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIRS = ['engine', 'gas'];
const IMPORT_RE = /^import \{([^}]+)\} from '([^']+)';[ \t]*\r?\n?/gm;
const EXPORT_RE = /^export (?:function|const) (\w+)/gm;
const HEADER = [
  '// ===== Gold Desk — ไฟล์นี้สร้างอัตโนมัติ ห้ามแก้ด้วยมือ =====',
  '// สร้างใหม่ด้วยคำสั่ง: node gold/tools/build-gas.mjs',
  '// ต้นฉบับอยู่ที่ gold/engine/*.js, gold/gas/*.js และ gold/gas/entry.gs',
  '',
].join('\n');

function readModules(root) {
  const mods = {};
  for (const d of DIRS) {
    const dir = join(root, d);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) {
      const id = d + '/' + f;
      mods[id] = { id, text: readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n') };
    }
  }
  return mods;
}

function parse(mod, mods) {
  const imports = [];
  for (const m of mod.text.matchAll(IMPORT_RE)) {
    const from = posix.normalize(posix.join(posix.dirname(mod.id), m[2]));
    if (!mods[from]) throw new Error(mod.id + ': imports missing module ' + m[2]);
    const names = m[1].split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
      const p = s.split(/\s+as\s+/);
      return { name: p[0], local: p[1] || p[0] };
    });
    imports.push({ from, names });
  }
  const exports = [...mod.text.matchAll(EXPORT_RE)].map((m) => m[1]);
  return { imports, exports };
}

function order(mods) {
  const ids = Object.keys(mods).sort();
  const deps = {};
  for (const id of ids) deps[id] = new Set(mods[id].imports.map((i) => i.from));
  const out = [], done = new Set();
  while (out.length < ids.length) {
    const ready = ids.filter((id) => !done.has(id) && [...deps[id]].every((d) => done.has(d)));
    if (!ready.length) {
      const left = ids.filter((id) => !done.has(id));
      throw new Error('import cycle among: ' + left.join(', '));
    }
    out.push(ready[0]); done.add(ready[0]);
  }
  return out;
}

function wrap(mod) {
  const lines = ["GD['" + mod.id + "'] = (function () {", "'use strict';"];
  for (const imp of mod.imports) {
    for (const n of imp.names) lines.push('const ' + n.local + " = GD['" + imp.from + "']." + n.name + ';');
  }
  const body = mod.text.replace(IMPORT_RE, '').replace(/^export (function|const) /gm, '$1 ').replace(/\s+$/, '');
  lines.push(body);
  lines.push('return { ' + mod.exports.map((n) => n + ': ' + n).join(', ') + ' };');
  lines.push('})();');
  return lines.join('\n');
}

export function buildGas(opts) {
  const root = opts.root;
  const mods = readModules(root);
  for (const id of Object.keys(mods)) Object.assign(mods[id], parse(mods[id], mods));
  for (const id of Object.keys(mods)) {
    for (const imp of mods[id].imports) {
      for (const n of imp.names) {
        if (!mods[imp.from].exports.includes(n.name)) {
          throw new Error(id + ": '" + imp.from + "' does not export " + n.name);
        }
      }
    }
  }
  const parts = [HEADER, 'var GD = {};', ''];
  for (const id of order(mods)) parts.push(wrap(mods[id]), '');
  const entry = join(root, 'gas', 'entry.gs');
  if (existsSync(entry)) parts.push(readFileSync(entry, 'utf8').replace(/\r\n/g, '\n').replace(/\s+$/, ''), '');
  return parts.join('\n');
}

const HERE = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = join(HERE, '..');
  const target = join(root, 'apps-script', 'GoldDesk.gs');
  const built = buildGas({ root });
  if (process.argv.includes('--check')) {
    const same = existsSync(target) && readFileSync(target, 'utf8') === built;
    console.log(same ? 'GoldDesk.gs ตรงกับต้นฉบับ' : 'GoldDesk.gs ไม่ตรงกับต้นฉบับ — รัน node gold/tools/build-gas.mjs');
    process.exit(same ? 0 : 1);
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, built);
  console.log('เขียน ' + target + ' (' + Math.round(built.length / 1024) + ' KB)');
}
