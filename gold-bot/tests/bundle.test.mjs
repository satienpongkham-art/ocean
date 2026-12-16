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
  for (const f of ['myFunction', 'setup', 'findChatId', 'tick', 'backtest', 'testSignal', 'signalAt', 'runBacktest']) {
    assert.equal(typeof ctx[f], 'function', f);
  }
});

test('myFunction is the first function and runs setup', () => {
  const src = readFileSync(new URL('../GoldBot.gs', import.meta.url), 'utf8');
  assert.equal(src.match(/^function (\w+)/m)[1], 'myFunction');
  const ctx = vm.createContext({});
  vm.runInContext(src, ctx);
  vm.runInContext('setup = function () { __n++; };', Object.assign(ctx, { __n: 0 }));
  ctx.myFunction();
  assert.equal(ctx.__n, 1);
});
