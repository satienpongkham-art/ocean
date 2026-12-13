// ===== Gold Desk — ส่วนเชื่อมกับ Google Apps Script =====
// ไฟล์นี้เป็นส่วนเดียวที่ใช้บริการของ Apps Script โดยตรง ส่วนตรรกะทั้งหมดอยู่ใน GD[...] ด้านบน
// ฟังก์ชันที่รันเองได้จากเมนู Apps Script: setup, selfTest   (onWatch / onNightly รันจาก trigger)
// หรือใช้เมนู "Gold Desk" ใน Google Sheet (onOpen) — ใส่ key, ตั้งค่าครั้งแรก, ทดสอบระบบ, แสดงรหัสลับ

function gdVersion() { return 'gold-desk'; }

// ---------- Sheet ----------

function tab_(ss, name) {
  var s = ss.getSheetByName(name);
  if (s) return s;
  s = ss.insertSheet(name);
  var head = GD['gas/store.js'].TABS[name];
  if (head) { s.appendRow(head); s.setFrozenRows(1); }
  return s;
}

// ค่าที่จะเขียนลงช่อง: ข้อความที่ Sheets อาจตีความเป็นสูตรหรือตัวเลข ให้ขึ้นต้นด้วย ' (Sheets ไม่เก็บ ' ตัวแรก)
function cell_(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return isFinite(v) ? v : '';
  if (typeof v === 'boolean') return v;
  if (v instanceof Date) return v;
  var s = typeof v === 'string' ? v : JSON.stringify(v);
  if (s.length > 49000) s = s.slice(0, 49000);
  return /^[=+\-@']/.test(s) ? "'" + s : s;
}
function text_(s) { return "'" + s; }

function widen_(sh, w) {
  var max = sh.getMaxColumns();
  if (w > max) sh.insertColumnsAfter(max, w - max);
}

// kv บนแท็บ state: หนึ่งแถวต่อคีย์ [คีย์, เวลาอัปเดต, JSON ช่องละ ≤40000 ตัวอักษร ...]
// แคชใช้ได้เฉพาะในช่วงที่ถือ lock อยู่ — lock() ล้างแคชตอนเข้าและออก เพื่อไม่ให้อ่านค่าเก่าที่งานอื่นเขียนทับไปแล้ว
function kvStore_(ss) {
  var rows = null, cells = {};
  function sheet() { return tab_(ss, 'state'); }
  function index() {
    if (rows) return rows;
    rows = {};
    var sh = sheet(), n = sh.getLastRow();
    if (n > 1) {
      var keys = sh.getRange(2, 1, n - 1, 1).getValues();
      for (var i = 0; i < keys.length; i++) if (keys[i][0] !== '') rows[String(keys[i][0])] = i + 2;
    }
    return rows;
  }
  return {
    get: function (key) {
      if (!Object.prototype.hasOwnProperty.call(cells, key)) {
        var r = index()[key], sh = sheet(), w = sh.getLastColumn();
        cells[key] = r && w > 2 ? sh.getRange(r, 3, 1, w - 2).getValues()[0].map(String) : [];
      }
      return GD['gas/store.js'].fromCells(cells[key]);
    },
    set: function (key, value) {
      var chunks = GD['gas/store.js'].toCells(value);
      var sh = sheet(), ix = index(), r = ix[key];
      if (!r) { r = Math.max(sh.getLastRow(), 1) + 1; ix[key] = r; }
      var w = Math.max(chunks.length + 2, sh.getLastColumn());
      widen_(sh, w);
      var row = [text_(key), new Date()];
      for (var i = 0; i < w - 2; i++) row.push(i < chunks.length ? text_(chunks[i]) : '');
      sh.getRange(r, 1, 1, w).setValues([row]);
      cells[key] = chunks;
    },
    reset: function () { rows = null; cells = {}; },
  };
}

function append_(ss, tab, rows) {
  if (!rows || !rows.length) return;
  var sh = tab_(ss, tab), w = 0;
  for (var i = 0; i < rows.length; i++) w = Math.max(w, rows[i].length);
  if (!w) return;
  widen_(sh, w);
  var vals = rows.map(function (r) { var o = []; for (var j = 0; j < w; j++) o.push(cell_(r[j])); return o; });
  sh.getRange(sh.getLastRow() + 1, 1, vals.length, w).setValues(vals);
}

function upsert_(ss, tab, id, row) {
  var sh = tab_(ss, tab), n = sh.getLastRow(), r = 0;
  if (n > 1) {
    var ids = sh.getRange(2, 1, n - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) { r = i + 2; break; }
  }
  if (!r) r = n + 1;
  widen_(sh, row.length);
  sh.getRange(r, 1, 1, row.length).setValues([row.map(cell_)]);
}

// ---------- io จริงของ Apps Script ----------

function fetch_(url, o) {
  o = o || {};
  var params = { method: o.method || 'get', muteHttpExceptions: true };
  var headers = {};
  for (var k in (o.headers || {})) if (k.toLowerCase() !== 'content-type') headers[k] = o.headers[k];
  params.headers = headers;
  if (o.payload !== undefined && o.payload !== null) { params.payload = o.payload; params.contentType = 'application/json'; }
  try {
    var res = UrlFetchApp.fetch(url, params);
    return { code: res.getResponseCode(), text: res.getContentText() };
  } catch (e) {
    return { code: 0, text: '' }; // ข้อความ error ของ UrlFetchApp อาจมี URL (token ของ Telegram) จึงไม่ส่งต่อ
  }
}

function gasIo_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  var kv = kvStore_(ss);
  return {
    props: {
      get: function (n) { return props.getProperty(n); },
      set: function (n, v) { props.setProperty(n, String(v)); },
    },
    kv: { get: kv.get, set: kv.set },
    log: {
      append: function (tab, rows) { append_(ss, tab, rows); },
      upsert: function (tab, id, row) { upsert_(ss, tab, id, row); },
    },
    http: { fetch: fetch_ },
    chartPng: function (bars) { return chartPng_(bars); },
    sleep: function (ms) { Utilities.sleep(ms); },
    lock: function (fn) {
      var l = LockService.getScriptLock();
      l.waitLock(30000);
      kv.reset();
      try { return fn(); } finally { kv.reset(); l.releaseLock(); }
    },
  };
}

// ---------- กราฟแท่งเทียนเป็นรูป PNG ให้ Gemini อ่าน (ใช้ไม่ได้ → null แล้วระบบใช้กฎแทน) ----------

function chartPng_(bars) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('chart') || ss.insertSheet('chart');
    sh.hideSheet();
    var old = sh.getCharts();
    for (var i = 0; i < old.length; i++) sh.removeChart(old[i]);
    sh.clearContents();
    var out = [], specs = [['h1', 1], ['h4', 7]];
    for (var k = 0; k < specs.length; k++) {
      var list = (bars && bars[specs[k][0]]) || [];
      if (list.length < 10) continue;
      var rows = list.map(function (b) {
        var d = new Date(b.t + 7 * 3600000);
        var hh = ('0' + d.getUTCHours()).slice(-2) + ':' + ('0' + d.getUTCMinutes()).slice(-2);
        return [text_(d.getUTCDate() + ' ' + hh), b.l, b.o, b.c, b.h];
      });
      var range = sh.getRange(1, specs[k][1], rows.length, 5);
      range.setValues(rows);
      var chart = sh.newChart().asCandlestickChart().addRange(range).setPosition(1, specs[k][1] + 12, 0, 0)
        .setOption('title', 'XAUUSD ' + specs[k][0].toUpperCase()).setOption('legend', { position: 'none' })
        .setOption('width', 900).setOption('height', 500).build();
      sh.insertChart(chart);
      out.push(Utilities.base64Encode(chart.getAs('image/png').getBytes()));
    }
    return out.length ? out : null;
  } catch (e) {
    return null;
  }
}

// ---------- จุดเข้าใช้งาน ----------

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function scrub_(msg) {
  var props = PropertiesService.getScriptProperties();
  var names = GD['gas/selftest.js'].REQUIRED_PROPS;
  var s = String(msg);
  for (var i = 0; i < names.length; i++) {
    var v = props.getProperty(names[i]);
    if (v) s = s.split(v).join('***');
  }
  return s.slice(0, 200);
}

function safe_(fn) {
  try { return fn(); } catch (e) {
    var m = String(e && e.message ? e.message : e);
    if (/lock/i.test(m)) return { ok: false, error: 'ระบบกำลังทำงานอีกงานอยู่ ลองใหม่อีกครั้งในอีกครู่' };
    return { ok: false, error: 'ระบบขัดข้อง: ' + scrub_(m) };
  }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  return json_(safe_(function () { return GD['gas/api.js'].handleGet(p, gasIo_(), Date.now()); }));
}

function doPost(e) {
  var body = null;
  try { body = JSON.parse(e && e.postData ? e.postData.contents : ''); } catch (x) { body = null; }
  if (!body || typeof body !== 'object') return json_({ ok: false, error: 'ข้อมูลที่ส่งมาอ่านไม่ได้ (ต้องเป็น JSON)' });
  return json_(safe_(function () { return GD['gas/api.js'].handlePost(body, gasIo_(), Date.now()); }));
}

function onWatch() {
  return GD['gas/watch.js'].runWatch(gasIo_(), Date.now()).ran;
}

function onNightly() {
  var t0 = Date.now();
  return GD['gas/job.js'].runNightlyJob(gasIo_(), t0, { startedAt: t0, clock: function () { return Date.now(); } }).ran;
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tabs = Object.keys(GD['gas/store.js'].TABS);
  for (var i = 0; i < tabs.length; i++) tab_(ss, tabs[i]);
  var io = gasIo_();
  io.lock(function () {
    var rows = GD['gas/store.js'].configRows(io.kv.get('settings') || {});
    for (var j = 0; j < rows.length; j++) io.log.upsert('config', rows[j][0], rows[j]);
  });

  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('APP_SECRET')) {
    var secret = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('APP_SECRET', secret);
    Logger.log('APP_SECRET (คัดลอกไปใส่ในแอป แล้วอย่าส่งให้ใคร): ' + secret);
  }

  var old = ScriptApp.getProjectTriggers();
  for (var k = 0; k < old.length; k++) {
    var fn = old[k].getHandlerFunction();
    if (fn === 'onWatch' || fn === 'onNightly') ScriptApp.deleteTrigger(old[k]);
  }
  ScriptApp.newTrigger('onWatch').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('onNightly').timeBased().everyDays(1).atHour(5).inTimezone('Asia/Bangkok').create();
  Logger.log('ตั้งเวลาแล้ว: onWatch ทุก 5 นาที, onNightly ทุกวัน 05:00 น. (เวลาไทย)');

  var b = GD['gas/job.js'].runBackfill(io, Date.now());
  Logger.log(backfillText_(b));
  return b;
}

function backfillText_(b) {
  return b.error ? 'ดึงประวัติราคาไม่สำเร็จ: ' + b.error + ' — ตั้งค่าให้ครบแล้วรัน setup อีกครั้ง'
    : 'ดึงประวัติราคาแล้ว ' + b.added + ' แท่ง (เรียก Twelve Data ' + b.calls + ' ครั้ง)';
}

function selfTestGemini_(io, key) {
  var prompt = {
    parts: [{ text: 'ทดสอบการเชื่อมต่อ ตอบ JSON โดยให้ ok_th เป็นคำว่า "พร้อม"' }],
    schema: { type: 'OBJECT', properties: { ok_th: { type: 'STRING' } }, required: ['ok_th'] },
    check: function (v) { return v && typeof v.ok_th === 'string' ? v : null; },
  };
  var cfg = GD['gas/store.js'].cfgFrom({}, {});
  var r = GD['gas/ai.js'].callAi(io, key, { offlineUntil: null, day: null, calls: 0, lastError: null }, Date.now(), cfg, prompt);
  return r.value ? { ok: true, detail: 'ตอบได้' } : { ok: false, error: r.ai.lastError };
}

function selfTestTelegram_(io, token) {
  var base = 'https://api.telegram.org/bot' + token + '/';
  var parse = function (t) { try { return JSON.parse(t); } catch (e) { return null; } };
  var me = io.http.fetch(base + 'getMe', { method: 'get' });
  var mj = parse(me.text);
  if (me.code !== 200 || !mj || !mj.ok) {
    return { ok: false, error: me.code === 401 || me.code === 404 ? 'token ไม่ถูกต้อง — ตรวจ TELEGRAM_TOKEN อีกครั้ง'
      : 'ติดต่อ Telegram ไม่ได้ (HTTP ' + me.code + ')' };
  }
  var bot = '@' + (mj.result && mj.result.username ? mj.result.username : 'bot');
  var chat = io.props.get('TELEGRAM_CHAT_ID');
  if (!chat) {
    var up = io.http.fetch(base + 'getUpdates', { method: 'get' });
    chat = up.code === 200 ? GD['gas/selftest.js'].findChatId(up.text) : null;
    if (!chat) return { ok: false, error: 'บอท ' + bot + ' ใช้ได้ แต่ยังหา chat id ไม่เจอ — ส่ง /start ให้บอทใน Telegram แล้วรัน selfTest อีกครั้ง' };
    io.props.set('TELEGRAM_CHAT_ID', chat);
  }
  var req = GD['gas/notify.js'].tgRequest(token, chat, '✅ Gold Desk เชื่อมต่อ Telegram แล้ว');
  var res = io.http.fetch(req.url, { method: 'post', headers: { 'Content-Type': 'application/json' }, payload: req.payload });
  var sj = parse(res.text);
  if (res.code !== 200 || !sj || !sj.ok) {
    return { ok: false, error: 'ส่งข้อความทดสอบไม่ได้ — ' + (sj && sj.description ? String(sj.description).slice(0, 120) : 'HTTP ' + res.code) };
  }
  return { ok: true, detail: 'บอท ' + bot + ' ส่งข้อความทดสอบแล้ว' };
}

function selfTest() {
  var io = gasIo_();
  var td = null, gemini = null, telegram = null;
  var tdKey = io.props.get('TWELVEDATA_KEY');
  if (tdKey) {
    var r = GD['gas/prices.js'].fetchLatest(io, tdKey, 1);
    td = r.ok ? { ok: true, detail: 'ดึงราคาได้' } : { ok: false, error: r.error };
  }
  var gKey = io.props.get('GEMINI_KEY');
  if (gKey) gemini = selfTestGemini_(io, gKey);
  var tok = io.props.get('TELEGRAM_TOKEN');
  if (tok) telegram = selfTestTelegram_(io, tok);
  var names = GD['gas/selftest.js'].REQUIRED_PROPS, has = {};
  for (var i = 0; i < names.length; i++) has[names[i]] = !!io.props.get(names[i]);
  var lines = GD['gas/selftest.js'].selfTestReport({ props: has, td: td, gemini: gemini, telegram: telegram });
  Logger.log(lines.join('\n'));
  return lines;
}

// ---------- เมนู "Gold Desk" ใน Google Sheet ----------
// ติดตั้งได้โดยไม่ต้องเข้าหน้าตั้งค่าของ Apps Script: วาง key ในกล่อง, กดตั้งค่า, กดทดสอบ (ใช้บนคอมพิวเตอร์ — แอป Sheets บนมือถือไม่แสดงเมนูนี้)

var KEY_ASK_ = [
  ['TWELVEDATA_KEY', 'Twelve Data', 'วาง API key ของ Twelve Data (twelvedata.com › API Keys)'],
  ['GEMINI_KEY', 'Gemini', 'วาง API key ของ Gemini (aistudio.google.com › Get API key)'],
  ['TELEGRAM_TOKEN', 'Telegram', 'วาง token ของบอท Telegram ที่ได้จาก @BotFather (หน้าตาแบบ 123456789:AA...)'],
];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Gold Desk')
    .addItem('1) ใส่ key', 'menuKeys')
    .addItem('2) ตั้งค่าครั้งแรก', 'menuSetup')
    .addItem('3) ทดสอบระบบ', 'menuSelfTest')
    .addSeparator()
    .addItem('แสดงรหัสลับของแอป', 'menuShowSecret')
    .addToUi();
}

function keyProblem_(name, v) {
  if (v.length < 8 || /\s/.test(v)) return 'สั้นเกินไปหรือมีช่องว่าง';
  if (name === 'TELEGRAM_TOKEN' && !/^\d+:[A-Za-z0-9_-]{20,}$/.test(v)) return 'ไม่ใช่รูปแบบ token ของ Telegram';
  return null;
}

function menuKeys() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var saved = [], kept = [], bad = [];
  for (var i = 0; i < KEY_ASK_.length; i++) {
    var name = KEY_ASK_[i][0], has = !!props.getProperty(name);
    var r = ui.prompt('Gold Desk — key ' + KEY_ASK_[i][1] + ' (' + (i + 1) + '/' + KEY_ASK_.length + ')',
      KEY_ASK_[i][2] + (has ? '\n\nมีค่าอยู่แล้ว — เว้นว่างแล้วกด OK เพื่อใช้ค่าเดิม' : ''), ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) break;
    var v = String(r.getResponseText() || '').trim();
    if (!v) { if (has) kept.push(name); continue; }
    var why = keyProblem_(name, v);
    if (why) { bad.push(name + ' (' + why + ')'); continue; }
    props.setProperty(name, v);
    saved.push(name);
  }
  var lines = [];
  if (saved.length) lines.push('✅ บันทึกแล้ว: ' + saved.join(', '));
  if (kept.length) lines.push('ใช้ค่าเดิม: ' + kept.join(', '));
  if (bad.length) lines.push('❌ ไม่ได้บันทึก: ' + bad.join(', ') + ' — คัดลอกใหม่แล้วกดเมนู 1) ใส่ key อีกครั้ง');
  if (!lines.length) lines.push('ยังไม่ได้บันทึก key ใดๆ');
  lines.push('');
  lines.push(props.getProperty('APP_SECRET') ? 'ขั้นต่อไป: เมนู 3) ทดสอบระบบ' : 'ขั้นต่อไป: เมนู 2) ตั้งค่าครั้งแรก');
  ui.alert('Gold Desk — key', lines.join('\n'), ui.ButtonSet.OK);
}

function menuSetup() {
  var ui = SpreadsheetApp.getUi();
  SpreadsheetApp.getActiveSpreadsheet().toast('กำลังสร้างแท็บ ตั้งเวลา และดึงประวัติราคา — ใช้เวลาประมาณ 2 นาที อย่าปิดหน้านี้', 'Gold Desk', 180);
  var b = setup();
  var secret = PropertiesService.getScriptProperties().getProperty('APP_SECRET');
  ui.alert('Gold Desk — ตั้งค่าครั้งแรกเสร็จแล้ว', [
    '✅ สร้างแท็บ และตั้งให้ตัวเฝ้าทำงานทุก 5 นาที (งานกลางคืน 05:00 น.)',
    (b.error ? '❌ ' : '✅ ') + backfillText_(b),
    '',
    'รหัสลับของแอป (ใส่ในแอปมือถือ อย่าส่งให้ใคร):',
    secret,
    '',
    'ขั้นต่อไป: เมนู 3) ทดสอบระบบ',
  ].join('\n'), ui.ButtonSet.OK);
}

function menuSelfTest() {
  var ui = SpreadsheetApp.getUi();
  var lines = selfTest();
  ui.alert('Gold Desk — ผลการทดสอบ', lines.join('\n'), ui.ButtonSet.OK);
}

function menuShowSecret() {
  var ui = SpreadsheetApp.getUi();
  var secret = PropertiesService.getScriptProperties().getProperty('APP_SECRET');
  ui.alert('Gold Desk — รหัสลับของแอป', secret
    ? secret + '\n\nใส่ในหน้าตั้งค่าของแอปมือถือ อย่าส่งให้ใคร'
    : 'ยังไม่มีรหัสลับ — กดเมนู 2) ตั้งค่าครั้งแรก ก่อน', ui.ButtonSet.OK);
}
