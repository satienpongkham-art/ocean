// Fake Google Apps Script services for running GoldDesk.gs inside node:vm.
// Records what the script did so tests can check secrets, locks and triggers.

function makeSheet(name, rec) {
  const data = [];
  const sheet = {
    name, data, hidden: false, frozen: 0, maxCols: 26, charts: [],
    getName() { return name; },
    getLastRow() { return data.length; },
    getLastColumn() { return data.reduce((m, r) => Math.max(m, r.length), 0); },
    getMaxColumns() { return sheet.maxCols; },
    insertColumnsAfter(after, n) { sheet.maxCols += n; },
    setFrozenRows(n) { sheet.frozen = n; },
    hideSheet() { sheet.hidden = true; },
    clearContents() { data.length = 0; },
    deleteRows(start, n) { data.splice(start - 1, n); },
    appendRow(row) { data.push(row.map(store)); },
    getRange(r, c, nr, nc) { return makeRange(sheet, r, c, nr || 1, nc || 1, rec); },
    newChart() { throw new Error('charts are not available in the fake'); },
    getCharts() { return sheet.charts.slice(); },
    insertChart(ch) { sheet.charts.push(ch); },
    removeChart(ch) { sheet.charts = sheet.charts.filter((x) => x !== ch); },
  };
  return sheet;
}

function store(v) { return typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v; }

function makeRange(sheet, r, c, nr, nc, rec) {
  return {
    getValues() {
      const out = [];
      for (let i = 0; i < nr; i++) {
        const row = sheet.data[r - 1 + i] || [];
        const o = [];
        for (let j = 0; j < nc; j++) { const v = row[c - 1 + j]; o.push(v === undefined ? '' : v); }
        out.push(o);
      }
      return out;
    },
    setValues(vals) {
      if (vals.length !== nr || vals.some((row) => row.length !== nc)) throw new Error('setValues: size mismatch on ' + sheet.name);
      if (c - 1 + nc > sheet.maxCols) throw new Error('setValues: past the last column of ' + sheet.name);
      rec.writes.push({ sheet: sheet.name, locked: rec.lockDepth > 0 });
      for (let i = 0; i < nr; i++) {
        const row = sheet.data[r - 1 + i] || (sheet.data[r - 1 + i] = []);
        for (let j = 0; j < nc; j++) {
          const v = vals[i][j];
          if (typeof v === 'string' && v.length > 50000) throw new Error('cell over 50000 chars on ' + sheet.name);
          if (v === undefined) throw new Error('undefined cell on ' + sheet.name);
          row[c - 1 + j] = store(v);
        }
      }
      for (let i = 0; i < r - 1; i++) if (!sheet.data[i]) sheet.data[i] = [];
      return this;
    },
    clearContent() {
      for (let i = 0; i < nr; i++) {
        const row = sheet.data[r - 1 + i];
        if (row) for (let j = 0; j < nc; j++) if (c - 1 + j < row.length) row[c - 1 + j] = '';
      }
      return this;
    },
  };
}

export function fakeGas(opts) {
  const rec = { writes: [], calls: [], logs: [], triggers: [], lockDepth: 0, nestedLocks: 0, sheets: {},
    menus: [], prompts: [], alerts: [], toasts: [] };
  const answers = (opts.answers || []).slice(); // prompt answers in order: { text, button: 'OK' | 'CANCEL' }
  const Button = { OK: 'OK', CANCEL: 'CANCEL', YES: 'YES', NO: 'NO', CLOSE: 'CLOSE' };
  const ui = {
    Button, ButtonSet: { OK: 'OK', OK_CANCEL: 'OK_CANCEL', YES_NO: 'YES_NO' },
    createMenu(caption) {
      const m = { caption, items: [] };
      const b = { addItem(label, fn) { m.items.push({ label, fn }); return b; }, addSeparator() { return b; },
        addToUi() { rec.menus.push(m); } };
      return b;
    },
    prompt(title, text) {
      rec.prompts.push({ title, text: text || '' });
      const a = answers.shift() || { text: '', button: 'CANCEL' };
      return { getResponseText: () => a.text, getSelectedButton: () => a.button };
    },
    alert(title, text) { rec.alerts.push({ title, text: text === undefined || typeof text !== 'string' ? '' : text }); return Button.OK; },
  };
  const props = Object.assign({}, opts.props || {});
  const ss = {
    getSheetByName(n) { return rec.sheets[n] || null; },
    insertSheet(n) { if (rec.sheets[n]) throw new Error('exists: ' + n); return (rec.sheets[n] = makeSheet(n, rec)); },
    getSheets() { return Object.values(rec.sheets); },
    toast(msg) { rec.toasts.push(String(msg)); },
  };
  const triggerBuilder = (fn) => {
    const t = { fn, every: null, atHour: null, tz: null };
    const b = {
      timeBased() { return b; },
      everyMinutes(n) { t.every = n + 'm'; return b; },
      everyDays(n) { t.every = n + 'd'; return b; },
      atHour(h) { t.atHour = h; return b; },
      nearMinute() { return b; },
      inTimezone(z) { t.tz = z; return b; },
      create() { rec.triggers.push(t); return { getHandlerFunction: () => fn }; },
    };
    return b;
  };
  const globals = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, getUi: () => ui, flush() {} },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (Object.prototype.hasOwnProperty.call(props, k) ? props[k] : null),
      setProperty: (k, v) => { props[k] = String(v); },
      getProperties: () => Object.assign({}, props),
      deleteProperty: (k) => { delete props[k]; },
    }) },
    UrlFetchApp: { fetch(url, o) {
      rec.calls.push({ url, opts: o || {} });
      const r = opts.http(url, o || {});
      return { getResponseCode: () => r.code, getContentText: () => r.text };
    } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput(s) { return { setMimeType() { return this; }, getContent() { return s; } }; } },
    LockService: { getScriptLock: () => ({
      waitLock() { if (rec.lockDepth > 0) rec.nestedLocks++; rec.lockDepth++; },
      tryLock() { this.waitLock(); return true; },
      releaseLock() { rec.lockDepth = Math.max(0, rec.lockDepth - 1); },
    }) },
    Utilities: { sleep() {}, getUuid: () => '0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0', base64Encode: () => 'iVBORw0KGgo=' },
    ScriptApp: {
      getProjectTriggers: () => rec.triggers.map((t) => ({ getHandlerFunction: () => t.fn, _t: t })),
      deleteTrigger(x) { rec.triggers = rec.triggers.filter((t) => t !== x._t); },
      newTrigger: triggerBuilder,
    },
    Logger: { log(s) { rec.logs.push(String(s)); } },
    console: { log() {}, error() {} },
  };
  return { globals, rec, props };
}
