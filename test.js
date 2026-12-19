// Run with Node.js 18 or later: node --test test.js
'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { readFileSync, mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const vm = require('node:vm');
const { compare } = require('./skills/ucp-feed-diff/scripts/diff.js');

const pair = 'native_commerce(checkout_eligibility:cart_eligibility)';
const checkout = 'native_commerce(checkout_eligibility)';
const cart = 'native_commerce(cart_eligibility)';
const item = (value, field = pair) => 'id\t' + field + '\n001\t' + value;
const none = 'id\n001\n';

test('all 36 transitions from explicit pairs to explicit or omitted flags', () => {
  // Build the expected states independently of the parser.
  const pairs = [
    ['TRUE:TRUE', true, true], ['TRUE:FALSE', true, false],
    ['FALSE:TRUE', false, true], ['FALSE:FALSE', false, false]
  ];
  const next = [...pairs, ['TRUE:', true, true], ['FALSE:', false, true],
    [':TRUE', false, true], [':FALSE', false, false], ['', false, true]];
  for (const [a, beforeCheckout, beforeCart] of pairs) {
    for (const [b, afterCheckout, afterCart] of next) {
      const { summary, changes } = compare(item(a), item(b));
      const events = [];
      if (beforeCheckout !== afterCheckout) events.push(afterCheckout ? 'checkout_on' : 'checkout_off');
      if (beforeCart !== afterCart) events.push(afterCart ? 'cart_on' : 'cart_off');
      const expected = events.length ? [{
        id: '001', events,
        before: { checkout: beforeCheckout, cart: beforeCart, merchant_id: '001' },
        after: { checkout: afterCheckout, cart: afterCart, merchant_id: '001' }
      }] : [];
      assert.deepEqual(changes, expected, a + ' to ' + b);
      assert.equal(summary.changed, expected.length);
      for (const name of ['checkout_on', 'checkout_off', 'cart_on', 'cart_off']) {
        assert.equal(summary[name], Number(events.includes(name)));
      }
    }
  }
});

test('legacy and single-flag headers replace the previous group', () => {
  for (const field of ['native_commerce', checkout]) {
    const diff = compare(item('TRUE:FALSE'), item('TRUE', field));
    assert.deepEqual(diff.changes[0].events, ['cart_on']);
  }
  assert.deepEqual(compare(item('TRUE:FALSE'), item('false', cart)).changes[0].events, ['checkout_off']);
  assert.deepEqual(compare(item('TRUE:FALSE'), none).changes[0].events, ['checkout_off', 'cart_on']);
  assert.deepEqual(compare(none, item('TRUE:FALSE')).changes[0].events, ['checkout_on', 'cart_off']);
});

test('disappearing explicit values can match the defaults', () => {
  const result = compare(item('FALSE:TRUE'), none);
  assert.equal(result.summary.changed, 0);
  assert.deepEqual(result.changes, []);
  assert.match(result.warnings.join(' '), /matching defaults: 2/);
  assert.equal(compare(item(':'), none).changes.length, 0);
});

test('compare exact text IDs and effective checkout identifiers across exports', () => {
  const a = 'id,merchant_item_id,' + pair + '\n01,ABC,TRUE:FALSE\n1,1,TRUE:TRUE\nB,,FALSE:TRUE\n';
  const b = 'id\t' + pair + '\n1\tTRUE:TRUE\n01\tFALSE:TRUE\nb\tTRUE:FALSE\n';
  const result = compare(a, b);
  assert.deepEqual(result.summary, {
    before: 3, after: 3, matched: 2, changed: 1, added: 1, removed: 1,
    checkout_on: 0, checkout_off: 1, cart_on: 1, cart_off: 0, id_changed: 1
  });
  assert.deepEqual(result.changes, [
    { id: '01', events: ['checkout_off', 'cart_on', 'id_changed'],
      before: { checkout: true, cart: false, merchant_id: 'ABC' },
      after: { checkout: false, cart: true, merchant_id: '01' } },
    { id: 'B', events: ['removed'], before: { checkout: false, cart: true, merchant_id: 'B' }, after: null },
    { id: 'b', events: ['added'], before: null, after: { checkout: true, cart: false, merchant_id: 'b' } }
  ]);
  assert.equal(compare('id,merchant_item_id\n1,abc', 'id,merchant_item_id\n1,ABC').summary.id_changed, 1);
});

test('CSV quotes, embedded line breaks, BOM, mixed case, repeated unscored headers and blank lines', () => {
  const input = '\uFEFF\r\n"ID","' + pair.toUpperCase() + '",variant_option,variant_option,consumer_notice,consumer_notice\r\n' +
    '"A,""B""",tRuE:fAlSe,"s,m","S\r\nM",,\r\n\r\n';
  const other = pair + '\tID\ttext\nTRUE:FALSE\t"A,""B"""\t"tab\tinside"';
  const result = compare(input, other);
  assert.equal(result.summary.matched, 1);
  assert.deepEqual(result.changes, []);
  assert.deepEqual(result.warnings, []);
});

test('no implicit gain or loss event for a new or absent ID', () => {
  const diff = compare('id', item('TRUE:FALSE'));
  assert.equal(diff.summary.added, 1);
  assert.equal(diff.summary.changed, 0);
  assert.equal(diff.summary.checkout_on, 0);
  assert.equal(diff.summary.cart_off, 0);
  assert.deepEqual(diff.changes[0].events, ['added']);
  assert.match(diff.warnings.join(' '), /only headers/);
});

test('reject corrupt or ambiguous input without echoing uploaded product values', () => {
  const invalid = [
    '', '\n', 'sku\n001', 'id,id\n001,001', 'id,merchant_item_id,MERCHANT_ITEM_ID\na,b,c',
    'id\n001\n001', 'id,description\n,missing', 'id,description\n001',
    'id,description\n001,x,y', 'id,description\n001,"bad', 'id,description\n001,"wrong"field',
    'id,description\n001,unquoted"wrong', 'id\tfield,other', 'id\n001\0',
    'id,' + checkout + ',' + cart + '\n001,TRUE,FALSE', 'id,cart_eligibility\n001,TRUE',
    item('TRUE', 'native_commerce(bad)'), item('FALSE', 'native_commerce(cart_eligibility:checkout_eligibility)'),
    item('TRUE'), item('1:0'), item('true:false:true'), item('SECRET_VALUE:FALSE'),
    item('TRUE:FALSE', checkout), item('yes', cart), item('false:true', 'native_commerce')
  ];
  for (const bad of invalid) {
    assert.throws(() => compare(none, bad), err => /^After feed, line \d+:/.test(err.message) && !err.message.includes('SECRET_VALUE'));
    assert.throws(() => compare(bad, none), /Before feed, line/);
  }
});

test('identifiers with object property names do not collide', () => {
  const x = 'id\n__proto__\nconstructor\ntoString';
  assert.equal(compare(x, x).summary.matched, 3);
});

test('same API in a standalone browser script', () => {
  const env = {};
  vm.runInNewContext(readFileSync(join(__dirname, 'skills/ucp-feed-diff/scripts/diff.js'), 'utf8'), env);
  assert.equal(env.FeedDiff.compare(item('FALSE:FALSE'), none).summary.cart_on, 1);
});

test('CLI emits machine-readable JSON and exit codes for reports, checks and invalid inputs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ucp-diff-'));
  const run = (...args) => spawnSync(process.execPath, [join(__dirname, 'cli.js'), ...args], { encoding: 'utf8' });
  try {
    const a = join(dir, 'before.tsv'), b = join(dir, 'after.tsv');
    writeFileSync(a, item('TRUE:FALSE'));
    writeFileSync(b, item('TRUE', checkout));
    const report = run(a, b);
    assert.equal(report.status, 0);
    assert.equal(JSON.parse(report.stdout).summary.cart_on, 1);
    assert.equal(run('--check', a, b).status, 1);
    assert.equal(run(a, b, '--check').status, 1);
    assert.equal(run(a, a, '--check').status, 0);
    assert.equal(run(a).status, 2);
    writeFileSync(b, item('SECRET_VALUE:FALSE'));
    const bad = run(a, b, '--check');
    assert.equal(bad.status, 2);
    assert.equal(bad.stdout, '');
    assert.match(JSON.parse(bad.stderr).error, /After feed/);
    assert.doesNotMatch(bad.stderr, /SECRET_VALUE/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
