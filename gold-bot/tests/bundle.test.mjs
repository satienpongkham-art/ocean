import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { bundle } from '../build.mjs';

test('GoldBot.gs is up to date with Logic.js + Bot.js (run node gold-bot/build.mjs)', () => {
  const onDisk = readFileSync(new URL('../GoldBot.gs', import.meta.url), 'utf8');
  assert.equal(onDisk, bundle());
});

test('GoldBot.gs loads as one Apps Script file', () => {
  const ctx = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../GoldBot.gs', import.meta.url), 'utf8'), ctx);
  for (const f of ['setup', 'findChatId', 'tick', 'backtest', 'signalAt', 'runBacktest']) {
    assert.equal(typeof ctx[f], 'function', f);
  }
});
