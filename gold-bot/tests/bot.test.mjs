import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadGas } from './load.mjs';
import { setup1World, toValues, thaiToMs } from './fixtures.mjs';
import { makeGas } from './gas-mock.mjs';

const H7 = 7 * 3600 * 1000;
const utcOf = (isoThai) => thaiToMs(isoThai) - H7; // เวลาไทย -> UTC ms
const PROPS = { TWELVE_DATA_KEY: 'TEST_KEY', TELEGRAM_TOKEN: '123:TEST', TELEGRAM_CHAT_ID: '42' };
const SETUP_TEXT = 'GoldBot ตั้งค่าเสร็จ ✅ จะหาสัญญาณ 14:00–24:00 เวลาไทย (จ.–ศ.) · ระบบนี้ไม่ส่งออเดอร์';
const FAIL_PREFIX = 'GoldBot ดึงข้อมูลไม่สำเร็จ 3 รอบติดกัน';
const SIGNAL_HEADER = ['เวลาแท่ง (ไทย)', 'setup', 'ทิศ', 'เข้า', 'SL', 'TP', 'หมายเหตุ'];
const NOTE_SENT = 'แจ้งแล้ว';
const NOTE_STALE = 'ไม่แจ้ง: ช้าเกิน 20 นาที';
const KEY_OF = { '15min': 'm15', '1h': 'h1', '4h': 'h4', '1day': 'd1' };

// Twelve Data จำลองที่เคารพเวลา: ส่งเฉพาะแท่งที่เปิดแล้ว ณ clock.utc (รวมแท่งที่กำลังก่อตัว เหมือน API จริง)
// clock.hideFrom = ซ่อนแท่ง 15m ที่เปิดตั้งแต่เวลานี้ (จำลอง API ช้าไปหนึ่งแท่ง)
function worldTwelve(world, clock) {
  return (params) => {
    const k = KEY_OF[params.interval];
    const nowT = clock.utc + H7;
    let bars = world[k].filter((b) => b.t <= nowT);
    if (k === 'm15' && clock.hideFrom != null) bars = bars.filter((b) => b.t < clock.hideFrom);
    bars = bars.slice(-Number(params.outputsize));
    const body = { meta: { symbol: 'XAU/USD', interval: params.interval }, values: toValues(bars, k === 'd1'), status: 'ok' };
    return { code: 200, body: JSON.stringify(body) };
  };
}

function env({ props = PROPS, world = setup1World({ pins: ['2026-12-14 14:45', '2026-12-14 15:00'] }), twelve, ...rest } = {}) {
  const clock = { utc: 0, hideFrom: null };
  const gas = makeGas({ props, twelve: twelve || worldTwelve(world, clock), ...rest });
  const g = loadGas(['Logic.js', 'Bot.js'], gas.globals);
  const at = (isoThai) => {
    clock.utc = utcOf(isoThai);
    vm.runInContext(`Date.now = function () { return ${clock.utc}; };`, g);
  };
  const tick = (isoThai) => { at(isoThai); g.runTick_(clock.utc); };
  const tdCalls = () => gas.calls.filter((c) => c.host === 'api.twelvedata.com');
  const tgTexts = () => gas.calls.filter((c) => c.method === 'sendMessage').map((c) => c.payload.text);
  const statusOf = (key) => {
    const row = gas.sheets.status.rows.find((r) => r[0] === key);
    return row && row[1];
  };
  return { ...gas, g, clock, world, at, tick, tdCalls, tgTexts, statusOf };
}

const signalText = (c) =>
  `GoldBot Setup1 BUY XAU/USD @${c.toFixed(2)} SL ${(c - 5).toFixed(2)} TP ${(c + 10).toFixed(2)} | เสี่ยง ≈$50 ที่ 0.1 lot`;

test('missing properties', () => {
  const e = env({ props: {} });
  assert.throws(() => e.g.setup(), /ยังไม่ได้ใส่ TWELVE_DATA_KEY ใน Script Properties/);
  e.tick('2026-12-14 15:01');
  assert.equal(e.tdCalls().length, 0);
  assert.equal(e.calls.length, 0);

});

test('without telegram: setup, ready and signal go to the owner email', () => {
  const e = env({ props: { TWELVE_DATA_KEY: 'TEST_KEY' } });
  e.g.setup();
  assert.equal(e.triggers.filter((t) => t.handler === 'tick').length, 1);
  e.tick('2026-12-14 15:01');
  assert.equal(e.calls.filter((c) => c.host === 'api.telegram.org').length, 0);
  assert.ok(e.mails.every((m) => m.to === 'owner@example.com'));
  const bodies = e.mails.map((m) => m.body);
  assert.equal(bodies[0], SETUP_TEXT);
  assert.ok(bodies[1].startsWith('GoldBot ระบบพร้อม'));
  assert.equal(bodies[2], signalText(e.world.pinBars[0].c));
  assert.equal(e.mails[2].subject, bodies[2]);
  assert.equal(e.sheets.signals.rows.length, 2);
  assert.equal(e.sheets.signals.rows[1][6], NOTE_SENT);

  // ใส่แค่ token แต่ยังไม่มี chat id -> ยังใช้อีเมล
  const e2 = env({ props: { TWELVE_DATA_KEY: 'TEST_KEY', TELEGRAM_TOKEN: '123:TEST' } });
  e2.g.setup();
  assert.equal(e2.calls.length, 0);
  assert.deepEqual(e2.mails.map((m) => m.body), [SETUP_TEXT]);
});

test('standalone script creates its own sheet and reuses it', () => {
  const e = env({ props: { TWELVE_DATA_KEY: 'TEST_KEY' }, standalone: true });
  e.g.setup();
  assert.deepEqual(e.created, ['Gold Bot - สัญญาณทอง']);
  assert.equal(e.props.GB_SHEET_ID, 'SHEET_1');
  assert.ok(e.logs.some((l) => l.includes('https://docs.google.com/spreadsheets/d/SHEET_1/edit')));
  e.g.setup();
  assert.equal(e.created.length, 1); // ไม่สร้างซ้ำ
  e.tick('2026-12-14 15:01');
  assert.equal(e.sheets.signals.rows.length, 2);

  const e2 = env({ props: { TWELVE_DATA_KEY: 'TEST_KEY' }, standalone: true });
  e2.g.runTick_(utcOf('2026-12-14 15:01')); // ยังไม่รัน setup: tick ไม่สร้างชีตเอง
  assert.equal(e2.created.length, 0);

  const e3 = env({ props: { TWELVE_DATA_KEY: 'TEST_KEY' }, standalone: true });
  e3.at('2026-12-14 15:01');
  e3.g.backtest(); // backtest ก่อน setup ก็ได้: สร้างชีตให้
  assert.equal(e3.created.length, 1);
  assert.ok(e3.sheets.backtest.rows.some((r) => r[0] === 'จำนวนไม้'));
  assert.equal(e3.mails.length, 0);
});

test('setup is idempotent', () => {
  const e = env({ triggers: ['other'] });
  e.g.setup();
  assert.deepEqual(e.tgTexts(), [SETUP_TEXT]);
  e.g.setup();
  const ticks = e.triggers.filter((t) => t.handler === 'tick');
  assert.equal(ticks.length, 1);
  assert.equal(ticks[0].minutes, 5);
  assert.equal(e.triggers.filter((t) => t.handler === 'other').length, 1); // ไม่แตะ trigger อื่น
  assert.deepEqual(Object.keys(e.sheets).sort(), ['backtest', 'signals', 'status']);
  assert.deepEqual(e.sheets.signals.rows, [SIGNAL_HEADER]); // ไม่เพิ่มหัวตารางซ้ำ
  assert.deepEqual(e.tgTexts(), [SETUP_TEXT, SETUP_TEXT]); // หนึ่งข้อความต่อการรัน setup หนึ่งครั้ง
  const sent = e.calls.find((c) => c.method === 'sendMessage');
  assert.equal(sent.url, 'https://api.telegram.org/bot123:TEST/sendMessage');
  assert.equal(sent.payload.chat_id, '42');
  assert.equal(e.tdCalls().length, 0);
});

test('no fetch outside window or on weekend', () => {
  const e = env();
  for (const t of ['2026-12-14 13:50', '2026-12-14 00:05', '2026-12-19 15:01', '2026-12-15 00:01']) e.tick(t);
  assert.equal(e.tdCalls().length, 0);
  assert.equal(e.calls.length, 0);
});

test('fetches 4 series once per bar', () => {
  const e = env();
  e.tick('2026-12-14 15:01');
  const c = e.tdCalls();
  assert.equal(c.length, 4);
  assert.deepEqual(c.map((x) => x.params.interval), ['15min', '1h', '4h', '1day']);
  assert.deepEqual(c.map((x) => x.params.outputsize), ['300', '300', '300', '10']);
  for (const x of c) {
    assert.equal(x.params.symbol, 'XAU/USD');
    assert.equal(x.params.timezone, 'Asia/Bangkok');
    assert.equal(x.params.apikey, 'TEST_KEY');
    assert.ok(x.url.startsWith('https://api.twelvedata.com/time_series?symbol=XAU%2FUSD&interval='));
    assert.ok(x.url.includes('&timezone=Asia%2FBangkok&apikey=TEST_KEY'));
  }
  e.tick('2026-12-14 15:06');
  e.tick('2026-12-14 15:14');
  assert.equal(e.tdCalls().length, 4);
  assert.equal(e.props.GB_LAST_FETCH_BAR, String(thaiToMs('2026-12-14 14:45')));
  e.tick('2026-12-14 15:16');
  assert.equal(e.tdCalls().length, 8);
});

test('ready message once per day', () => {
  const e = env({ world: setup1World({ pins: ['2026-12-14 16:00'] }) });
  e.tick('2026-12-14 15:01');
  assert.equal(e.tgTexts().length, 1);
  assert.ok(e.tgTexts()[0].startsWith('GoldBot ระบบพร้อม 14/12/2026 · เทรนด์ 4h ขึ้น · 1h ขึ้น · แนว '));
  e.tick('2026-12-14 15:16');
  assert.equal(e.tgTexts().length, 1);
  assert.equal(e.props.GB_READY_DAY, '2026-12-14');
  assert.equal(e.statusOf('เทรนด์ 4h'), 'ขึ้น');
  assert.equal(e.statusOf('ผิดพลาดติดกัน'), 0);
});

test('signal sent once, logged, and not repeated', () => {
  const e = env(); // แท่ง 14:45 และ 15:00 เข้าเงื่อนไขทั้งคู่
  const [p1, p2] = e.world.pinBars;
  e.tick('2026-12-14 15:01'); // แท่ง 15:00 ยังก่อตัวอยู่ ห้ามใช้
  const texts = e.tgTexts();
  assert.equal(texts.length, 2);
  assert.ok(texts[0].startsWith('GoldBot ระบบพร้อม'));
  assert.equal(texts[1], signalText(p1.c));
  assert.equal(e.sheets.signals.rows.length, 2);
  const row = e.sheets.signals.rows[1];
  assert.equal(row[0], "'2026-12-14 14:45"); // ' = เก็บเป็นข้อความใน Sheets
  assert.equal(row[2], 'BUY');
  assert.equal(row[3], p1.c);
  assert.equal(row.length, 7);
  assert.equal(row[6], NOTE_SENT);
  assert.equal(e.props.GB_SIGNAL_DAY, '2026-12-14');
  assert.equal(e.props.GB_LAST_EVAL_T, String(p1.t));

  e.tick('2026-12-14 15:16'); // แท่ง 15:00 ก็เข้าเงื่อนไข แต่วันนี้ส่งไปแล้ว
  assert.ok(p2);
  assert.equal(e.tgTexts().length, 2);
  assert.equal(e.sheets.signals.rows.length, 2);
  assert.equal(e.props.GB_LAST_EVAL_T, String(p2.t));
});

test('api error json counts as failure', () => {
  const bodies = [
    { code: 200, body: JSON.stringify({ status: 'error', code: 429, message: 'limit' }) },
    { code: 200, body: '<html>not json</html>' },
    { code: 503, body: 'Service Unavailable' },
    { code: 200, body: JSON.stringify({ status: 'ok', meta: {} }) }
  ];
  for (const bad of bodies) {
    const clock = { utc: 0, hideFrom: null };
    const good = worldTwelve(setup1World({ pins: ['2026-12-14 14:45'] }), clock);
    let ok = false;
    const e = env({ twelve: (p) => (ok ? good(p) : bad) });
    const t = (iso) => { clock.utc = utcOf(iso); e.tick(iso); };
    t('2026-12-14 15:01');
    t('2026-12-14 15:06');
    assert.equal(e.tgTexts().length, 0);
    t('2026-12-14 15:11');
    const texts = e.tgTexts();
    assert.equal(texts.length, 1, bad.body);
    assert.ok(texts[0].startsWith(FAIL_PREFIX + ': '), texts[0]);
    assert.equal(e.props.GB_FAIL_COUNT, '3');
    assert.equal(e.props.GB_LAST_FETCH_BAR, undefined);
    assert.equal(e.statusOf('ผิดพลาดติดกัน'), 3);
    assert.ok(!JSON.stringify(e.sheets.status.rows).includes('TEST_KEY'));
    t('2026-12-14 15:12');
    assert.equal(e.tgTexts().length, 1); // แจ้งครั้งเดียว
    assert.equal(e.props.GB_FAIL_COUNT, '4');
    assert.equal(e.sheets.signals, undefined); // ไม่มีสัญญาณปลอม

    ok = true;
    t('2026-12-14 15:16');
    assert.equal(e.props.GB_FAIL_COUNT, '0');
    assert.equal(e.statusOf('ผิดพลาดติดกัน'), 0);
  }
  const e = env({ twelve: () => bodies[0] });
  for (const iso of ['2026-12-14 15:01', '2026-12-14 15:06', '2026-12-14 15:11']) e.tick(iso);
  assert.equal(e.tgTexts()[0], FAIL_PREFIX + ': ' + e.statusOf('ข้อผิดพลาดล่าสุด'));
  assert.match(e.tgTexts()[0], /429/);
  assert.match(e.tgTexts()[0], /limit/);
});

test('network error message hides the api key', () => {
  const props = { ...PROPS, TWELVE_DATA_KEY: 'TEST/KEY+1' }; // รูป encodeURIComponent ต่างจากรูปดิบ
  for (const form of [(k) => k, (k) => encodeURIComponent(k)]) {
    const e = env({ props, twelve: () => { throw new Error('Address unavailable: apikey=' + form('TEST/KEY+1')); } });
    e.at('2026-12-14 15:01');
    assert.doesNotThrow(() => e.g.tick()); // ดึงข้อมูลไม่สำเร็จจัดการภายใน ไม่โยนต่อ
    assert.equal(e.props.GB_FAIL_COUNT, '1');
    const err = e.statusOf('ข้อผิดพลาดล่าสุด');
    assert.ok(err.includes('Address unavailable: apikey=***'), err);
    assert.ok(!err.includes('TEST/KEY+1') && !err.includes('TEST%2FKEY%2B1'), err);
  }
});

test('third failure alert is sent even if the status sheet fails', () => {
  const e = env({ twelve: () => ({ code: 503, body: 'down' }) });
  e.g.sheet_('status');
  e.sheets.status.clear = () => { throw new Error('sheet broken'); };
  for (const iso of ['2026-12-14 15:01', '2026-12-14 15:06', '2026-12-14 15:11']) e.tick(iso);
  assert.equal(e.props.GB_FAIL_COUNT, '3');
  assert.equal(e.tgTexts().length, 1);
  assert.ok(e.tgTexts()[0].startsWith(FAIL_PREFIX + ': '));
});

test('signals sheet failure does not repeat the alert', () => {
  const world = setup1World({ pins: ['2026-12-14 14:45', '2026-12-15 14:45'], until: '2026-12-15 16:00' });
  const e = env({ world });
  const [mon, tue] = world.pinBars;
  e.g.sheet_('signals', SIGNAL_HEADER);
  const append = e.sheets.signals.appendRow;
  e.sheets.signals.appendRow = () => { throw new Error('sheet broken'); };
  assert.throws(() => e.tick('2026-12-14 15:01'), /sheet broken/);
  const setups = () => e.tgTexts().filter((t) => t.startsWith('GoldBot Setup'));
  assert.deepEqual(setups(), [signalText(mon.c)]);
  assert.equal(e.props.GB_SIGNAL_DAY, '2026-12-14');
  e.tick('2026-12-14 15:16'); // แท่งถัดไป: ตรวจ 14:45 ซ้ำได้ แต่วันนี้ส่งไปแล้ว
  e.tick('2026-12-14 15:31');
  assert.equal(setups().length, 1);
  e.sheets.signals.appendRow = append;
  e.tick('2026-12-15 15:01'); // วันถัดไปยังส่งได้
  assert.deepEqual(setups(), [signalText(mon.c), signalText(tue.c)]);
  assert.equal(e.sheets.signals.rows.length, 2);
  assert.equal(e.props.GB_SIGNAL_DAY, '2026-12-15');
});

test('failed signal send is retried on the next bar and sent once', () => {
  let down = true;
  const e = env({ telegramOk: (p) => !(down && p.text.startsWith('GoldBot Setup')) });
  const [p1] = e.world.pinBars;
  assert.throws(() => e.tick('2026-12-14 15:01'), /Telegram/);
  assert.equal(e.props.GB_SIGNAL_DAY, undefined);
  down = false;
  e.tick('2026-12-14 15:06'); // แท่งเดิม ไม่ดึงซ้ำ
  e.tick('2026-12-14 15:16');
  e.tick('2026-12-14 15:31');
  const delivered = e.calls.filter((c) => c.method === 'sendMessage' && c.ok && c.payload.text.startsWith('GoldBot Setup'));
  assert.deepEqual(delivered.map((c) => c.payload.text), [signalText(p1.c)]);
  assert.equal(e.sheets.signals.rows.length, 2);
  assert.equal(e.sheets.signals.rows[1][6], NOTE_SENT);
  assert.equal(e.calls.filter((c) => c.ok && c.payload.text.startsWith('GoldBot ระบบพร้อม')).length, 1);
});

test('lagging bar is caught up without duplicates', () => {
  const e = env(); // 14:45 และ 15:00 เข้าเงื่อนไข
  const [p1] = e.world.pinBars;
  e.clock.hideFrom = thaiToMs('2026-12-14 14:45');
  e.tick('2026-12-14 15:01'); // API ยังไม่มีแท่ง 14:45
  assert.equal(e.tgTexts().filter((t) => t.startsWith('GoldBot Setup')).length, 0);
  assert.equal(e.props.GB_LAST_EVAL_T, String(thaiToMs('2026-12-14 14:30')));
  e.tick('2026-12-14 15:06'); // แท่งเดิม ไม่ดึงซ้ำ
  assert.equal(e.tdCalls().length, 4);
  e.clock.hideFrom = null;
  e.tick('2026-12-14 15:16');
  assert.equal(e.tgTexts().filter((t) => t.startsWith('GoldBot Setup')).length, 1); // ตามทันที่ 15:16 ทันที
  e.tick('2026-12-14 15:31');
  e.tick('2026-12-14 15:46');
  const sigs = e.tgTexts().filter((t) => t.startsWith('GoldBot Setup'));
  assert.deepEqual(sigs, [signalText(p1.c)]);
  assert.equal(e.sheets.signals.rows.length, 2);
  assert.equal(e.sheets.signals.rows[1][6], NOTE_SENT);
  assert.equal(e.tgTexts().filter((t) => t.startsWith('GoldBot ระบบพร้อม')).length, 1);
});

test('signal older than 20 minutes is logged but not sent', () => {
  const world = setup1World({ pins: ['2026-12-14 19:15'], until: '2026-12-14 20:15' });
  const e = env({ world });
  const [pin] = world.pinBars;
  e.tick('2026-12-14 20:14'); // รันครั้งแรกของวัน: แท่ง 19:15 ปิด 19:30 ช้าเกิน 20 นาทีแล้ว
  assert.equal(e.tgTexts().filter((t) => t.startsWith('GoldBot Setup')).length, 0);
  assert.equal(e.tgTexts().filter((t) => t.startsWith('GoldBot ระบบพร้อม')).length, 1);
  assert.equal(e.sheets.signals.rows.length, 2);
  const row = e.sheets.signals.rows[1];
  assert.equal(row[0], "'2026-12-14 19:15");
  assert.equal(row[3], pin.c);
  assert.equal(row[6], NOTE_STALE);
  assert.equal(e.props.GB_SIGNAL_DAY, '2026-12-14'); // ใช้สิทธิ์ของวันนี้แล้ว
  e.tick('2026-12-14 20:16');
  assert.equal(e.tgTexts().filter((t) => t.startsWith('GoldBot Setup')).length, 0);
  assert.equal(e.sheets.signals.rows.length, 2);
});

test('failed signal send that becomes stale is logged, not sent', () => {
  let down = true;
  const e = env({ world: setup1World({ pins: ['2026-12-14 14:45'] }), telegramOk: (p) => !(down && p.text.startsWith('GoldBot Setup')) });
  assert.throws(() => e.tick('2026-12-14 15:01'), /Telegram/);
  assert.throws(() => e.tick('2026-12-14 15:16'), /Telegram/); // แท่ง 14:45 ปิด 15:00 ยังไม่เกิน 20 นาที
  down = false;
  e.tick('2026-12-14 15:31'); // เกิน 20 นาทีแล้ว
  assert.equal(e.calls.filter((c) => c.ok && c.payload.text.startsWith('GoldBot Setup')).length, 0);
  assert.equal(e.sheets.signals.rows.length, 2);
  assert.equal(e.sheets.signals.rows[1][0], "'2026-12-14 14:45");
  assert.equal(e.sheets.signals.rows[1][6], NOTE_STALE);
  assert.equal(e.props.GB_SIGNAL_DAY, '2026-12-14');
});

test('failed fail-alert is retried once and cleared after a good fetch', () => {
  const clock = { utc: 0, hideFrom: null };
  const good = worldTwelve(setup1World({ pins: ['2026-12-14 14:45'], until: '2026-12-14 16:00' }), clock);
  let ok = false;
  let tgDown = true;
  const e = env({
    twelve: (p) => (ok ? good(p) : { code: 503, body: 'down' }),
    telegramOk: (p) => !(tgDown && p.text.startsWith(FAIL_PREFIX))
  });
  const t = (iso) => { clock.utc = utcOf(iso); e.tick(iso); };
  const alerts = () => e.calls.filter((c) => c.method === 'sendMessage' && c.ok && c.payload.text.startsWith(FAIL_PREFIX));
  t('2026-12-14 15:01');
  t('2026-12-14 15:06');
  assert.throws(() => t('2026-12-14 15:11'), /Telegram/); // รอบที่ 3: ส่งแจ้งเตือนไม่สำเร็จ
  assert.equal(e.props.GB_FAIL_COUNT, '3');
  assert.equal(e.props.GB_FAIL_ALERTED, undefined);
  assert.equal(alerts().length, 0);
  tgDown = false;
  t('2026-12-14 15:12'); // รอบที่ 4: ส่งได้
  assert.equal(alerts().length, 1);
  assert.equal(e.props.GB_FAIL_ALERTED, '1');
  t('2026-12-14 15:13'); // รอบที่ 5: ไม่ส่งซ้ำ
  assert.equal(alerts().length, 1);
  assert.equal(e.props.GB_FAIL_COUNT, '5');

  ok = true;
  t('2026-12-14 15:16');
  assert.equal(e.props.GB_FAIL_COUNT, '0');
  assert.equal(e.props.GB_FAIL_ALERTED, undefined);

  ok = false; // ล้มเหลวรอบใหม่ แจ้งได้อีกครั้ง
  t('2026-12-14 15:31');
  t('2026-12-14 15:36');
  assert.equal(alerts().length, 1);
  t('2026-12-14 15:41');
  assert.equal(alerts().length, 2);
  assert.equal(e.props.GB_FAIL_ALERTED, '1');
});

test('backtest writes summary', () => {
  const e = env({ props: { TWELVE_DATA_KEY: 'TEST_KEY' }, world: setup1World({ pins: ['2026-12-14 14:45'] }) });
  e.at('2026-12-14 17:01');
  e.g.backtest();
  assert.equal(e.tgTexts().length, 0);
  assert.equal(e.calls.filter((c) => c.host === 'api.telegram.org').length, 0);
  assert.deepEqual(e.tdCalls().map((x) => x.params.outputsize), ['5000', '1500', '500', '100']);
  const rows = e.sheets.backtest.rows;
  const find = (k) => rows.find((r) => r[0] === k);
  assert.ok(find('จำนวนไม้'));
  assert.ok(find('อัตราชนะ'));
  assert.ok(find('กำไรรวม ($ ที่ 0.1 lot)'));
  assert.ok(find('ช่วงข้อมูล')[1].endsWith(' ถึง 2026-12-14 16:45')); // ไม่รวมแท่ง 17:00 ที่ยังก่อตัว
  assert.ok(rows.some((r) => r.includes('ข้อมูลย้อนหลังไม่รับประกันอนาคต')));
  const hi = rows.findIndex((r) => r[0] === 'เวลาแท่ง (ไทย)');
  assert.ok(hi > 0);
  const trades = rows.slice(hi + 1);
  assert.equal(trades.length, 1);
  assert.equal(trades[0][0], "'2026-12-14 14:45");
  assert.equal(trades[0][2], 'BUY');
  assert.equal(trades[0][6], 'ยังเปิดอยู่');

  e.g.backtest(); // ล้างแล้วเขียนใหม่ ไม่ต่อท้าย
  assert.equal(e.sheets.backtest.rows.length, rows.length);
});

test('findChatId saves the chat id', () => {
  const e = env({ props: { TELEGRAM_TOKEN: '123:TEST' }, updates: [{ update_id: 1, message: { chat: { id: 7 } } }, { update_id: 2, message: { chat: { id: 42 } } }] });
  e.g.findChatId();
  assert.equal(e.props.TELEGRAM_CHAT_ID, '42');
  assert.equal(e.calls[0].url, 'https://api.telegram.org/bot123:TEST/getUpdates');
  assert.ok(e.logs.some((l) => l.includes('TELEGRAM_CHAT_ID')));

  const empty = env({ props: { TELEGRAM_TOKEN: '123:TEST' } });
  assert.throws(() => empty.g.findChatId(), /ส่งข้อความหาบอทก่อน แล้วรันใหม่/);
  assert.throws(() => env({ props: {} }).g.findChatId(), /ยังไม่ได้ใส่ TELEGRAM_TOKEN/);
});

test('tick logs, records in status, and rethrows unexpected errors', () => {
  const e = env({ telegramOk: false });
  e.at('2026-12-14 15:01');
  assert.throws(() => e.g.tick(), /Telegram/); // ให้ Apps Script ส่งอีเมลแจ้งทริกเกอร์ล้มเหลว
  assert.equal(e.statusOf('รันล่าสุด'), "'2026-12-14 15:01");
  assert.equal(e.tdCalls().length, 4);
  assert.match(e.statusOf('ข้อผิดพลาดล่าสุด'), /Telegram/);
  assert.ok(!e.statusOf('ข้อผิดพลาดล่าสุด').includes('123:TEST'));
  assert.ok(e.logs.length > 0);
  assert.equal(e.props.GB_READY_DAY, undefined); // ส่งไม่สำเร็จ -> ลองใหม่แท่งถัดไป
});

test('testSignal emails a clearly marked sample with the latest price', () => {
  const e = env({ props: { TWELVE_DATA_KEY: 'TEST_KEY' } });
  e.at('2026-12-14 15:01');
  e.g.testSignal();
  assert.equal(e.mails.length, 1);
  const body = e.mails[0].body;
  assert.ok(body.startsWith('🧪 ทดสอบ ห้ามเปิดออเดอร์ · GoldBot Setup1 BUY XAU/USD @'));
  assert.ok(e.mails[0].subject.startsWith('🧪 ทดสอบ ห้ามเปิดออเดอร์'));
  assert.ok(body.endsWith('ดึงราคาได้ ✅'));
  assert.equal(e.sheets.signals, undefined);

  const bad = env({ props: { TWELVE_DATA_KEY: 'TEST_KEY' }, twelve: () => ({ code: 200, body: JSON.stringify({ status: 'error', code: 401, message: 'bad key TEST_KEY' }) }) });
  bad.g.testSignal();
  assert.equal(bad.mails.length, 1);
  assert.match(bad.mails[0].body, /การแจ้งเตือนใช้งานได้ ✅ แต่ดึงราคาไม่สำเร็จ ❌/);
  assert.ok(!bad.mails[0].body.includes('TEST_KEY'));

  assert.throws(() => env({ props: {} }).g.testSignal(), /ยังไม่ได้ใส่ TWELVE_DATA_KEY/);
});
