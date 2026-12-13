// รายงาน selfTest (ภาษาไทย) และการหา chat id ของ Telegram จาก getUpdates
export const REQUIRED_PROPS = ['TWELVEDATA_KEY', 'GEMINI_KEY', 'TELEGRAM_TOKEN', 'TELEGRAM_CHAT_ID', 'APP_SECRET'];

const HOW = {
  TWELVEDATA_KEY: 'สมัครฟรีที่ twelvedata.com แล้ววาง API key ใน Script Properties',
  GEMINI_KEY: 'สร้าง key ฟรีที่ aistudio.google.com แล้ววางใน Script Properties',
  TELEGRAM_TOKEN: 'สร้างบอทกับ @BotFather (/newbot) แล้ววาง token ใน Script Properties',
  TELEGRAM_CHAT_ID: 'ส่ง /start ให้บอทของคุณ แล้วรัน selfTest อีกครั้ง ระบบจะหาให้เอง',
  APP_SECRET: 'รันฟังก์ชัน setup หนึ่งครั้ง ระบบจะสร้างให้',
};

function check(label, r) {
  if (!r) return '⏭️ ' + label + ': ข้ามไป (ยังตั้งค่าไม่ครบ)';
  return r.ok ? '✅ ' + label + (r.detail ? ' — ' + r.detail : ' ใช้ได้') : '❌ ' + label + ': ' + (r.error || 'ไม่ผ่าน');
}

export function selfTestReport(o) {
  const lines = [];
  for (const n of REQUIRED_PROPS) {
    lines.push(o.props && o.props[n] ? '✅ ตั้ง ' + n + ' แล้ว' : '❌ ยังไม่ได้ตั้ง ' + n + ' — ' + HOW[n]);
  }
  lines.push(check('ราคา Twelve Data', o.td));
  lines.push(check('Gemini', o.gemini));
  lines.push(check('Telegram', o.telegram));
  return lines;
}

export function findChatId(updatesText) {
  let j = null;
  try { j = JSON.parse(updatesText); } catch (e) { return null; }
  const list = j && Array.isArray(j.result) ? j.result : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i].message;
    if (m && m.chat && m.chat.id !== undefined) return String(m.chat.id);
  }
  return null;
}
