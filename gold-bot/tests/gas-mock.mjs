// บริการของ Google Apps Script แบบจำลองสำหรับทดสอบ Bot.js (ไม่มีการเชื่อมต่อเครือข่ายจริง)
// twelve(params, url) -> {code, body} สำหรับ URL ของ Twelve Data
// telegramOk = false หรือฟังก์ชัน (payload) => false -> Telegram ตอบ {ok:false} (HTTP 400) · updates = ผลของ getUpdates
// ทุกการเรียก UrlFetchApp ถูกบันทึกใน calls: {host, url, params} หรือ {host, url, method, payload, ok}

function response(code, body) {
  return { getResponseCode: () => code, getContentText: () => body };
}

function makeSheet(name) {
  const rows = [];
  return {
    rows,
    getName: () => name,
    appendRow(row) { rows.push(Array.from(row)); return this; },
    clear() { rows.length = 0; return this; },
    getLastRow: () => rows.length,
    getRange(r, c, nr, nc) {
      return {
        setValues(vals) {
          // Apps Script โยนข้อผิดพลาดเมื่อขนาดไม่ตรงกับช่วง
          if (vals.length !== nr || vals.some((v) => v.length !== nc)) {
            throw new Error(`setValues size mismatch: ${nr}x${nc}`);
          }
          for (let i = 0; i < nr; i++) {
            while (rows.length < r + i) rows.push([]);
            const row = rows[r - 1 + i];
            for (let j = 0; j < nc; j++) row[c - 1 + j] = vals[i][j];
          }
          return this;
        }
      };
    }
  };
}

export function makeGas({ props = {}, twelve, telegramOk = true, updates = [], triggers: initialTriggers = [], standalone = false } = {}) {
  const store = { ...props };
  const calls = [];
  const mails = []; // MailApp.sendEmail: {to, subject, body}
  const created = []; // ชื่อไฟล์ที่ SpreadsheetApp.create สร้าง
  const sheets = {};
  const logs = [];
  const triggers = initialTriggers.map((h) => makeTrigger(h, 5));

  function makeTrigger(handler, minutes) {
    return { handler, minutes, getHandlerFunction: () => handler };
  }

  const scriptProps = {
    getProperty: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setProperty(k, v) { store[k] = String(v); return scriptProps; },
    setProperties(obj) { for (const k of Object.keys(obj)) store[k] = String(obj[k]); return scriptProps; },
    deleteProperty(k) { delete store[k]; return scriptProps; }
  };

  const UrlFetchApp = {
    fetch(url, opts = {}) {
      const u = new URL(url);
      if (u.host === 'api.twelvedata.com') {
        const params = Object.fromEntries(u.searchParams);
        calls.push({ host: u.host, url, params });
        const r = twelve ? twelve(params, url) : { code: 500, body: '' };
        return response(r.code, r.body);
      }
      if (u.host === 'api.telegram.org') {
        const method = u.pathname.split('/').pop();
        const payload = opts.payload ? { ...opts.payload } : undefined;
        const ok = method === 'getUpdates' || (typeof telegramOk === 'function' ? telegramOk(payload) : telegramOk);
        calls.push({ host: u.host, url, method, payload, ok });
        if (method === 'getUpdates') return response(200, JSON.stringify({ ok: true, result: updates }));
        if (!ok) return response(400, JSON.stringify({ ok: false, error_code: 400, description: 'Bad Request: chat not found' }));
        return response(200, JSON.stringify({ ok: true, result: { message_id: calls.length } }));
      }
      throw new Error('unexpected host ' + u.host);
    }
  };

  const spreadsheet = {
    getId: () => 'SHEET_1',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/SHEET_1/edit',
    getSheetByName: (n) => sheets[n] || null,
    insertSheet(n) {
      if (sheets[n]) throw new Error('sheet exists: ' + n);
      sheets[n] = makeSheet(n);
      return sheets[n];
    }
  };

  const ScriptApp = {
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger(t) {
      const i = triggers.indexOf(t);
      if (i >= 0) triggers.splice(i, 1);
    },
    newTrigger(handler) {
      return {
        timeBased: () => ({
          everyMinutes: (n) => ({
            create() { const t = makeTrigger(handler, n); triggers.push(t); return t; }
          })
        })
      };
    }
  };

  const globals = {
    UrlFetchApp,
    PropertiesService: { getScriptProperties: () => scriptProps },
    // standalone = สคริปต์ที่ไม่ได้ผูกกับชีต: getActiveSpreadsheet() คืน null
    SpreadsheetApp: {
      getActiveSpreadsheet: () => (standalone ? null : spreadsheet),
      create(name) { created.push(name); return spreadsheet; },
      openById(id) { if (id !== 'SHEET_1') throw new Error('no sheet ' + id); return spreadsheet; }
    },
    MailApp: { sendEmail(to, subject, body) { mails.push({ to, subject, body }); } },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) },
    ScriptApp,
    Logger: { log: (...a) => { logs.push(a.map(String).join(' ')); } }
  };

  return { globals, calls, mails, created, sheets, props: store, triggers, logs };
}
