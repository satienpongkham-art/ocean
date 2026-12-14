import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// โหลดไฟล์ Apps Script (path เทียบกับ gold-bot/) เข้า context เดียวกัน เหมือนที่ Apps Script ทำ
export function loadGas(files, globals = {}) {
  const ctx = vm.createContext({ ...globals });
  for (const f of files) {
    const file = path.join(ROOT, f);
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  }
  return ctx;
}
