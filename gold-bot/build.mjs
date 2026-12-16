// รวม Logic.js + Bot.js เป็นไฟล์เดียว GoldBot.gs (คัดลอกวางใน Apps Script ครั้งเดียวจบ)
// รัน: node gold-bot/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('.', import.meta.url);
export function bundle() {
  const read = (f) => readFileSync(new URL(f, dir), 'utf8').trimEnd();
  return [
    '// GoldBot.gs — ไฟล์รวม (สร้างจาก Logic.js + Bot.js ด้วย node gold-bot/build.mjs ห้ามแก้ไฟล์นี้ตรง ๆ)',
    '// วางทั้งไฟล์นี้ในโปรเจกต์ Apps Script ไฟล์เดียว',
    '',
    '// ปุ่ม "เรียกใช้" ของ Apps Script เลือก myFunction ไว้ให้ตั้งแต่แรก: กดเรียกใช้ได้เลย = รัน setup()',
    'function myFunction() { setup(); }',
    '',
    read('Logic.js'),
    '',
    read('Bot.js'),
    ''
  ].join('\n');
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  writeFileSync(new URL('GoldBot.gs', dir), bundle());
  console.log('wrote gold-bot/GoldBot.gs');
}
