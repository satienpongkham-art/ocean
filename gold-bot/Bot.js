// Bot.js - ส่วนเชื่อมต่อภายนอกของ GoldBot (Twelve Data, Telegram, Google Sheet, ตัวตั้งเวลา)
//
// ทำงานอย่างไร: รัน setup() หนึ่งครั้ง ระบบจะสร้างตัวตั้งเวลา (trigger) ให้เรียก tick() ทุก 5 นาที
// บนเซิร์ฟเวอร์ของ Google (ไม่ต้องเปิดคอมพิวเตอร์ทิ้งไว้) tick() ดึงแท่งราคา XAU/USD จาก Twelve Data
// ตรวจสัญญาณตามกฎใน Logic.js แล้วแจ้งเตือนและบันทึกลง Google Sheet
// การแจ้งเตือน: ถ้าใส่ TELEGRAM_TOKEN และ TELEGRAM_CHAT_ID ครบ จะส่งเข้า Telegram
// ถ้าไม่ใส่ จะส่งอีเมลถึงเจ้าของสคริปต์ (Gmail ของคุณเอง) แทน
// ชีต: ถ้าสคริปต์ผูกกับ Google Sheet จะใช้ชีตนั้น ถ้าไม่ผูก setup() จะสร้างชีตใหม่ให้ (GB_SHEET_ID)
//
// ระบบนี้เป็นผู้ช่วยแจ้งสัญญาณเท่านั้น: ไม่ส่งออเดอร์ และไม่เชื่อมต่อโบรกเกอร์ใด ๆ ทั้งสิ้น
// คีย์และโทเคนเก็บใน Script Properties เท่านั้น (TWELVE_DATA_KEY จำเป็น · TELEGRAM_TOKEN, TELEGRAM_CHAT_ID ไม่บังคับ)
// ห้ามพิมพ์คีย์ลงในโค้ดนี้
//
// ฟังก์ชันที่ลงท้ายด้วย _ เป็นฟังก์ชันภายใน (ไม่แสดงในเมนู Run ของ Apps Script)

var GB_LIVE_SIZES = { m15: 300, h1: 300, h4: 300, d1: 10 };
var GB_BACKTEST_SIZES = { m15: 5000, h1: 1500, h4: 500, d1: 100 };
var GB_BAR_MS = 15 * 60000;
var GB_SIGNAL_HEADER = ['เวลาแท่ง (ไทย)', 'setup', 'ทิศ', 'เข้า', 'SL', 'TP', 'หมายเหตุ'];
var GB_STALE_MS = 20 * 60000; // สัญญาณที่แท่งปิดนานกว่านี้แล้ว ไม่ส่ง Telegram (บันทึกในชีตอย่างเดียว)
var GB_NOTE_SENT = 'แจ้งแล้ว';
var GB_NOTE_STALE = 'ไม่แจ้ง: ช้าเกิน 20 นาที';
var GB_KV_HEADER = ['หัวข้อ', 'ค่า'];
var GB_SETUP_TEXT = 'GoldBot ตั้งค่าเสร็จ ✅ จะหาสัญญาณ 14:00–24:00 เวลาไทย (จ.–ศ.) · ระบบนี้ไม่ส่งออเดอร์';
var GB_FAIL_TEXT = 'GoldBot ดึงข้อมูลไม่สำเร็จ 3 รอบติดกัน: ';
var GB_SHEET_NAME = 'Gold Bot - สัญญาณทอง';
var GB_TEST_PREFIX = '🧪 ทดสอบ ห้ามเปิดออเดอร์ · ';
var GB_RESULT_TEXT = { TP: 'ถึงเป้า', SL: 'โดนตัดขาดทุน', TIME: 'ปิดตามเวลา', OPEN: 'ยังเปิดอยู่' };

// ---- ฟังก์ชันที่ผู้ใช้กด Run ได้ ----

// ตั้งค่าครั้งแรก (รันซ้ำได้): สร้างชีต, ตั้งเวลา tick ทุก 5 นาที (เหลือตัวเดียวเสมอ), ส่งข้อความยืนยัน
function setup() {
  props_();
  var ss = spreadsheet_(true);
  Logger.log('ชีตของ GoldBot: ' + ss.getUrl());
  sheet_('signals', GB_SIGNAL_HEADER);
  sheet_('status', GB_KV_HEADER);
  sheet_('backtest', GB_KV_HEADER);
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create();
  notify_(GB_SETUP_TEXT);
}

// หา chat id จากข้อความล่าสุดที่ส่งหาบอท แล้วบันทึกเป็น TELEGRAM_CHAT_ID
function findChatId() {
  var token = prop_('TELEGRAM_TOKEN');
  var res = fetch_('https://api.telegram.org/bot' + token + '/getUpdates', { muteHttpExceptions: true }, token);
  var json = parseJson_(res.getContentText());
  if (res.getResponseCode() !== 200 || !json || !json.ok) {
    throw new Error('เรียก Telegram getUpdates ไม่สำเร็จ (HTTP ' + res.getResponseCode() + ') ตรวจ TELEGRAM_TOKEN อีกครั้ง');
  }
  var list = json.result || [];
  for (var i = list.length - 1; i >= 0; i--) {
    var msg = list[i] && list[i].message;
    if (msg && msg.chat && msg.chat.id !== undefined && msg.chat.id !== null) {
      PropertiesService.getScriptProperties().setProperty('TELEGRAM_CHAT_ID', String(msg.chat.id));
      Logger.log('บันทึก TELEGRAM_CHAT_ID = ' + msg.chat.id + ' เรียบร้อย ขั้นต่อไปให้รัน setup()');
      return;
    }
  }
  throw new Error('ยังไม่พบข้อความถึงบอท: ส่งข้อความหาบอทก่อน แล้วรันใหม่');
}

// เรียกโดยตัวตั้งเวลา ทุก 5 นาที; ข้อผิดพลาดที่ไม่คาดคิดจะถูกบันทึกใน log และชีต status
// แล้วโยนต่อ เพื่อให้ Apps Script ส่งอีเมลแจ้งเตือนเมื่อทริกเกอร์ล้มเหลว
// (ดึงข้อมูลไม่สำเร็จจัดการภายใน runTick_ แล้ว ไม่ถูกโยนมาถึงตรงนี้)
function tick() {
  try {
    runTick_(Date.now());
  } catch (e) {
    var msg = errText_(e);
    Logger.log('tick ผิดพลาด: ' + msg);
    try {
      writeStatus_(thaiMs(Date.now()), null, null, numProp_('GB_FAIL_COUNT'), msg);
    } catch (e2) {
      Logger.log('บันทึกชีต status ไม่สำเร็จ: ' + errText_(e2));
    }
    throw e;
  }
}

// ทดสอบย้อนหลังด้วยข้อมูลจาก Twelve Data แล้วเขียนผลลงชีต backtest (ไม่ส่งแจ้งเตือน)
function backtest() {
  var ss = spreadsheet_(true); // สคริปต์ที่ไม่ผูกชีต: สร้างชีตให้ถ้ายังไม่มี
  var data = fetchAll_(GB_BACKTEST_SIZES);
  var last = lastClosedIndex(data.m15, 15, thaiMs(Date.now()));
  if (last < 0) throw new Error('ไม่มีแท่ง 15 นาทีที่ปิดแล้วสำหรับทดสอบย้อนหลัง');
  data.m15 = data.m15.slice(0, last + 1); // ตัดแท่งที่ยังก่อตัวอยู่ออก
  var ctx = buildContext(data);
  var r = runBacktest(ctx);
  var s = r.summary;
  var m15 = ctx.m15;
  var summary = [
    GB_KV_HEADER,
    ['จำนวนไม้', s.count],
    ['ชนะ', s.wins],
    ['แพ้', s.losses],
    ['ปิดตามเวลา', s.timeouts],
    ['ยังเปิดอยู่', s.open],
    ['อัตราชนะ', (s.winRate * 100).toFixed(1) + '%'],
    ['กำไรรวม ($ ที่ 0.1 lot)', s.totalUsd],
    ['แพ้ติดกันสูงสุด', s.maxLossStreak],
    ['ช่วงข้อมูล', fmtThai_(m15[0].t) + ' ถึง ' + fmtThai_(m15[m15.length - 1].t)],
    ['หมายเหตุ', 'ข้อมูลย้อนหลังไม่รับประกันอนาคต']
  ];
  var table = [['เวลาแท่ง (ไทย)', 'setup', 'ทิศ', 'เข้า', 'SL', 'TP', 'ผล', 'ราคาออก', 'เวลาออก (ไทย)', '$ ที่ 0.1 lot']];
  for (var i = 0; i < r.trades.length; i++) {
    var t = r.trades[i];
    table.push(signalRow_(t).concat([
      GB_RESULT_TEXT[t.result] || t.result,
      t.exit === null ? '-' : round2_(t.exit),
      t.exitT === null ? '-' : cellTime_(t.exitT),
      t.usd
    ]));
  }
  var sh = sheet_('backtest');
  sh.clear();
  sh.getRange(1, 1, summary.length, 2).setValues(summary);
  sh.getRange(summary.length + 2, 1, table.length, table[0].length).setValues(table);
  Logger.log('backtest เสร็จ: ' + s.count + ' ไม้, กำไรรวม $' + s.totalUsd + ' (ดูแท็บ backtest ใน ' + ss.getUrl() + ')');
}

// ส่งข้อความทดสอบ 1 ครั้ง: ดูหน้าตาสัญญาณ + เช็กว่าอีเมล/Telegram ได้รับจริง + เช็กคีย์ Twelve Data
// ใช้ราคาปิดล่าสุดจริง แต่ข้อความขึ้นต้นด้วย "ทดสอบ ห้ามเปิดออเดอร์" เสมอ และไม่บันทึกลงชีต signals
function testSignal() {
  props_();
  var text;
  try {
    var bars = fetchSeries_('15min', 3);
    var c = bars[bars.length - 1].c;
    var sig = { setup: 1, dir: 1, entry: c, sl: c - pointsToPrice(GB.SL_POINTS), tp: c + pointsToPrice(GB.TP_POINTS) };
    text = GB_TEST_PREFIX + formatSignal(sig) + ' · ดึงราคาได้ ✅';
  } catch (e) {
    text = GB_TEST_PREFIX + 'การแจ้งเตือนใช้งานได้ ✅ แต่ดึงราคาไม่สำเร็จ ❌ ' + errText_(e);
  }
  notify_(text);
  Logger.log('ส่งข้อความทดสอบแล้ว: ' + text);
}

// ---- ฟังก์ชันภายใน ----

// หนึ่งรอบของตัวตั้งเวลา ณ เวลา UTC nowUtcMs (แยกออกมาเพื่อทดสอบได้)
function runTick_(nowUtcMs) {
  var nowT = thaiMs(nowUtcMs);
  var barT = Math.floor(nowT / GB_BAR_MS) * GB_BAR_MS - GB_BAR_MS; // แท่ง 15m ที่เพิ่งปิด
  var closeT = barT + GB_BAR_MS;
  if (!isWeekday(barT) || !inWindow(minuteOfDay(closeT), GB.START_MIN, GB.END_MIN)) return;
  var sp = PropertiesService.getScriptProperties();
  if (sp.getProperty('GB_LAST_FETCH_BAR') === String(barT)) return; // ดึงแท่งนี้ไปแล้ว (ประหยัดโควตา)
  try {
    props_();
  } catch (e) {
    Logger.log(errText_(e));
    return;
  }

  var data;
  try {
    data = fetchAll_(GB_LIVE_SIZES);
  } catch (e) {
    var n = numProp_('GB_FAIL_COUNT') + 1;
    sp.setProperty('GB_FAIL_COUNT', String(n));
    // แจ้งครั้งเดียวต่อช่วงที่ล้มเหลว; ตั้งธงหลังส่งสำเร็จเท่านั้น (ส่งไม่ได้ -> ลองใหม่รอบถัดไป)
    // แจ้งก่อนเขียนชีต เพื่อไม่ให้ชีตที่ล้มเหลวกลบการแจ้งเตือน
    if (n >= 3 && sp.getProperty('GB_FAIL_ALERTED') !== '1') {
      notify_(GB_FAIL_TEXT + errText_(e));
      sp.setProperty('GB_FAIL_ALERTED', '1');
    }
    try {
      writeStatus_(nowT, null, null, n, errText_(e));
    } catch (e2) {
      Logger.log('บันทึกชีต status ไม่สำเร็จ: ' + errText_(e2));
    }
    return;
  }
  sp.setProperties({ GB_FAIL_COUNT: '0', GB_LAST_FETCH_BAR: String(barT) });
  sp.deleteProperty('GB_FAIL_ALERTED');

  var ctx = buildContext(data);
  var m15 = ctx.m15;
  var last = lastClosedIndex(m15, 15, nowT);
  var view = marketView(ctx, closeT);
  if (last < 0) {
    writeStatus_(nowT, null, view, 0, 'ยังไม่มีแท่ง 15 นาทีที่ปิดแล้ว');
    return;
  }

  var today = dayKey(barT);
  if (sp.getProperty('GB_READY_DAY') !== today) {
    notify_(formatReady(view, nowT));
    sp.setProperty('GB_READY_DAY', today);
  }

  // ตรวจแท่งที่ยังไม่เคยตรวจ (รวมแท่งที่ API ส่งช้า) ย้อนหลังไม่เกิน 1 ชั่วโมง
  var lastEval = numProp_('GB_LAST_EVAL_T');
  var from = m15.length;
  for (var k = 0; k < m15.length; k++) {
    if (m15[k].t > lastEval && m15[k].t + GB_BAR_MS >= nowT - 3600000) { from = k; break; }
  }
  var used = {};
  var signalDay = sp.getProperty('GB_SIGNAL_DAY');
  if (signalDay) used[signalDay] = true;
  var sigs = scanSignals(ctx, from, last, used);
  for (var i = 0; i < sigs.length; i++) {
    // สัญญาณที่ช้าเกิน 20 นาที (เช่นรันครั้งแรกกลางช่วง หรือส่งไม่สำเร็จจนเลยเวลา) ราคาอาจไปไกลแล้ว: บันทึกอย่างเดียว
    var fresh = sigs[i].closeT >= nowT - GB_STALE_MS;
    if (fresh) notify_(formatSignal(sigs[i]));
    sp.setProperty('GB_SIGNAL_DAY', sigs[i].day); // บันทึกก่อนเขียนชีต เพื่อไม่ส่งซ้ำแม้ชีตล้มเหลว
    sheet_('signals', GB_SIGNAL_HEADER).appendRow(signalRow_(sigs[i]).concat([fresh ? GB_NOTE_SENT : GB_NOTE_STALE]));
  }
  sp.setProperty('GB_LAST_EVAL_T', String(Math.max(lastEval, m15[last].t)));
  writeStatus_(nowT, m15[last].t, view, 0, '');
}

function fetchSeries_(interval, outputsize) {
  var key = prop_('TWELVE_DATA_KEY');
  var url = 'https://api.twelvedata.com/time_series?symbol=' + encodeURIComponent(GB.SYMBOL) +
    '&interval=' + interval + '&outputsize=' + outputsize +
    '&timezone=' + encodeURIComponent('Asia/Bangkok') + '&apikey=' + encodeURIComponent(key);
  var res = fetch_(url, { muteHttpExceptions: true }, key);
  var code = res.getResponseCode();
  var text = res.getContentText();
  var where = 'Twelve Data (' + interval + ')';
  if (code !== 200) throw new Error(where + ' ตอบกลับ HTTP ' + code + ': ' + clip_(text, key));
  var json = parseJson_(text);
  if (!json) throw new Error(where + ' ส่งข้อมูลที่อ่านไม่ได้ (ไม่ใช่ JSON): ' + clip_(text, key));
  if (json.status === 'error') {
    throw new Error(where + ' แจ้งข้อผิดพลาด ' + json.code + ': ' + clip_(String(json.message), key));
  }
  if (!json.values || !json.values.length) throw new Error(where + ' ไม่มีข้อมูลแท่งราคา (values)');
  return parseBars(json.values);
}

function fetchAll_(sizes) {
  return {
    m15: fetchSeries_('15min', sizes.m15),
    h1: fetchSeries_('1h', sizes.h1),
    h4: fetchSeries_('4h', sizes.h4),
    d1: fetchSeries_('1day', sizes.d1)
  };
}

// แจ้งเตือน: Telegram ถ้าตั้งค่าครบ ไม่งั้นส่งอีเมลถึงเจ้าของสคริปต์
function notify_(text) {
  var p = props_();
  if (p.token && p.chatId) {
    sendTelegram_(text, p);
    return;
  }
  var to = Session.getEffectiveUser().getEmail();
  if (!to) throw new Error('ส่งอีเมลแจ้งเตือนไม่ได้: ไม่พบอีเมลของเจ้าของสคริปต์');
  MailApp.sendEmail(to, text.length > 120 ? text.slice(0, 120) + '…' : text, text);
}

function sendTelegram_(text, p) {
  var res = fetch_('https://api.telegram.org/bot' + p.token + '/sendMessage', {
    method: 'post',
    payload: { chat_id: p.chatId, text: text },
    muteHttpExceptions: true
  }, p.token);
  var json = parseJson_(res.getContentText());
  if (!json || !json.ok) {
    var why = json && json.description ? json.description : clip_(res.getContentText(), p.token);
    throw new Error('ส่งข้อความ Telegram ไม่สำเร็จ (HTTP ' + res.getResponseCode() + '): ' + why);
  }
}

// ชีตที่ผูกกับสคริปต์ หรือชีตที่ setup() สร้างไว้ (GB_SHEET_ID); create = true ให้สร้างถ้ายังไม่มี
function spreadsheet_(create) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var sp = PropertiesService.getScriptProperties();
  var id = sp.getProperty('GB_SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  if (!create) throw new Error('ยังไม่มีชีตของ GoldBot: รัน setup() ก่อน');
  ss = SpreadsheetApp.create(GB_SHEET_NAME);
  sp.setProperty('GB_SHEET_ID', ss.getId());
  return ss;
}

function sheet_(name, headerRow) {
  var ss = spreadsheet_(false);
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (headerRow && sh.getLastRow() === 0) sh.appendRow(headerRow);
  return sh;
}

// TWELVE_DATA_KEY จำเป็น · Telegram ไม่บังคับ (ค่าว่าง = ใช้อีเมลแทน)
function props_() {
  return { key: prop_('TWELVE_DATA_KEY'), token: optProp_('TELEGRAM_TOKEN'), chatId: optProp_('TELEGRAM_CHAT_ID') };
}

function optProp_(name) {
  var v = PropertiesService.getScriptProperties().getProperty(name);
  return v === null || v === undefined ? '' : String(v).trim();
}

function prop_(name) {
  var v = PropertiesService.getScriptProperties().getProperty(name);
  v = v === null || v === undefined ? '' : String(v).trim();
  if (!v) throw new Error('ยังไม่ได้ใส่ ' + name + ' ใน Script Properties');
  return v;
}

// ค่าสถานะที่ยังไม่ถูกตั้งถือเป็น 0
function numProp_(name) {
  var n = Number(PropertiesService.getScriptProperties().getProperty(name));
  return isFinite(n) ? n : 0;
}

// UrlFetchApp.fetch ที่ไม่ปล่อยคีย์/โทเคนออกไปในข้อความผิดพลาด (ข้อผิดพลาดเครือข่ายมักมี URL ติดมา)
function fetch_(url, opts, secret) {
  try {
    return UrlFetchApp.fetch(url, opts);
  } catch (e) {
    throw new Error('เชื่อมต่อไม่สำเร็จ: ' + redact_(errText_(e), secret));
  }
}

function writeStatus_(nowT, lastBarT, view, failCount, err) {
  var lv = [];
  if (view && view.levels) for (var i = 0; i < view.levels.length; i++) lv.push(view.levels[i].price.toFixed(2));
  var rows = [
    GB_KV_HEADER,
    ['รันล่าสุด', cellTime_(nowT)],
    ['แท่งล่าสุด', lastBarT === null ? '-' : cellTime_(lastBarT)],
    ['เทรนด์ 4h', view ? trendWord(view.trendH4) : '-'],
    ['เทรนด์ 1h', view ? trendWord(view.trendH1) : '-'],
    ['แนว', lv.length ? lv.join(' / ') : '-'],
    ['ผิดพลาดติดกัน', failCount],
    ['ข้อผิดพลาดล่าสุด', err || '-']
  ];
  var sh = sheet_('status');
  sh.clear();
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
}

function signalRow_(sig) {
  return [cellTime_(sig.t), sig.setup, sig.dir > 0 ? 'BUY' : 'SELL', round2_(sig.entry), round2_(sig.sl), round2_(sig.tp)];
}

// Thai-local ms -> 'YYYY-MM-DD HH:MM'
function fmtThai_(tMs) {
  var d = new Date(tMs);
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + ' ' +
    p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes());
}

// เวลาสำหรับเขียนลงชีต: ขึ้นต้นด้วย ' ให้ Sheets เก็บเป็นข้อความ (ไม่แปลงเป็นวันที่ตาม locale)
function cellTime_(tMs) { return "'" + fmtThai_(tMs); }

function round2_(x) { return Math.round(x * 100) / 100; }

function parseJson_(text) {
  try { return JSON.parse(text); } catch (e) { return null; }
}

function errText_(e) { return (e && e.message) ? e.message : String(e); }

// ลบทั้งรูปดิบและรูปที่ encodeURIComponent แล้ว
function redact_(text, secret) {
  var s = String(text);
  if (!secret) return s;
  s = s.split(secret).join('***');
  var enc = encodeURIComponent(secret);
  return enc === secret ? s : s.split(enc).join('***');
}

function clip_(text, secret) {
  var s = redact_(String(text === null || text === undefined ? '' : text), secret);
  return s.length > 200 ? s.slice(0, 200) + '…' : s;
}
