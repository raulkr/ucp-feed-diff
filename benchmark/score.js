#!/usr/bin/env node
'use strict';

// No package installation or network access required.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const rows = ['00', '01', '10', '11'];
const columns = ['00', '01', '10', '11', '0-', '1-', '-0', '-1', '--'];

// Independent answer key from Google's Merchant Center UCP guide.
// Each complete upload replaces the flag group. First digit is checkout.
const key = {
  '00': '00', '01': '01', '10': '10', '11': '11',
  '0-': '01', '1-': '11', '-0': '00', '-1': '01', '--': '01'
};
const metadata = {
  version: 1,
  source: 'https://developers.google.com/merchant/ucp/guides/overview/merchant-center#cart-eligibility',
  rules_checked: '2026-12-19',
  encoding: 'Checkout first, cart second. 1 = TRUE, 0 = FALSE, - = omitted.',
  scope: 'Synthetic full replacements for the same eligible product, approved for free listings with dev.ucp.shopping.cart declared. Predict feed signals if processed. No live uploads, format validation, account checks or evidence about merchant incident rates.',
  rows, columns
};

function fixture(pair) {
  const flags = ['checkout_eligibility', 'cart_eligibility'];
  const positions = [0, 1].filter(i => pair[i] !== '-');
  if (!positions.length) return 'id\nitem-1\n';
  const name = positions.map(i => flags[i]).join(':');
  const value = positions.map(i => pair[i] === '1' ? 'TRUE' : 'FALSE').join(':');
  return 'id\tnative_commerce(' + name + ')\nitem-1\t' + value + '\n';
}
const cases = rows.flatMap(before => columns.map(incoming => ({
  id: before + '/' + incoming, before, incoming, expected: key[incoming],
  before_tsv: fixture(before), after_tsv: fixture(incoming)
})));

function parse(text) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  if (lines.length !== rows.length) throw Error('Expected four rows of nine two-bit predictions.');
  return lines.map((line, i) => {
    const values = line.trim().split(/[ \t]+/);
    if (values.length !== columns.length || values.some(v => !/^[01]{2}$/.test(v))) {
      throw Error('Row ' + (i + 1) + ' must contain nine pairs from 00, 01, 10, 11.');
    }
    return values;
  });
}

function assess(predictions) {
  const result = {
    exact: 0, wrong: 0, missed_changes: 0, partial_changes: 0,
    false_alerts: 0, incorrect_cases: [], predictions
  };
  cases.forEach(({ id, before, expected }, i) => {
    const actual = predictions[Math.floor(i / columns.length)][i % columns.length];
    if (expected === actual) {
      result.exact++;
      return;
    }
    result.wrong++;
    result.incorrect_cases.push(id);
    if (expected === before) result.false_alerts++;
    else if (actual === before) result.missed_changes++;
    else if ([0, 1].some(j => actual[j] === expected[j] && actual[j] !== before[j])) {
      result.partial_changes++;
    }
  });
  return result;
}

function run(predict) {
  return assess(rows.map(before => columns.map(incoming => predict(before, incoming))));
}
function scoreTool() {
  const { compare } = require('../skills/ucp-feed-diff/scripts/diff.js');
  return run((before, incoming) => {
    const report = compare(fixture(before), fixture(incoming));
    assert.equal(report.summary.matched, 1, 'Expected one matching product');
    // A differential tool omits rows with no effective changes.
    if (!report.changes.length) return before;
    assert.equal(report.changes.length, 1);
    const change = report.changes[0];
    assert.equal(change.id, 'item-1');
    const encode = state => {
      assert.equal(typeof state.checkout, 'boolean');
      assert.equal(typeof state.cart, 'boolean');
      return String(+state.checkout) + String(+state.cart);
    };
    assert.equal(encode(change.before), before);
    return encode(change.after);
  });
}
function build() {
  const local = file => path.join(__dirname, file);
  const saved = file => assess(parse(fs.readFileSync(local(file), 'utf8')));
  const methods = {
    feed_diff: scoreTool(),
    merge_if_present: run((old, next) => [...next].map((v, i) => v === '-' ? old[i] : v).join('')),
    checkout_only: run((old, next) => (next[0] === '1' ? '1' : '0') + old[1]),
    without_guide: saved('without-guide.txt'),
    with_guide: saved('with-guide.txt')
  };
  const total = cases.length;
  const changed = cases.filter(c => c.before !== c.expected).length;
  const results = {
    ...metadata, total, changed, stable: total - changed,
    scoring: 'One point for an exact pair. All cases weighted equally. Compare predictions by row then column.',
    trials: {
      design: 'One response per condition from the same assistant family in separate contexts. Answers are now public. No population estimate. Building these results rescores saved answers only.',
      task: 'task.txt',
      without_guide: { instruction: 'Use your existing knowledge only.', response: 'without-guide.txt' },
      with_guide: { instruction: 'Use Google’s official Merchant Center UCP guide before answering.', response: 'with-guide.txt' }
    },
    methods
  };
  const write = (name, value) => fs.writeFileSync(local(name), JSON.stringify(value, null, 2) + '\n');
  write('cases.json', { ...metadata, cases });
  write('results.json', results);
  for (const [method, score] of Object.entries(methods)) console.log(method, score.exact + '/' + total);
  if (methods.feed_diff.wrong) process.exitCode = 1;
}

try {
  const args = process.argv.slice(2);
  if (args.length !== 1) throw Error('Usage: node benchmark/score.js predictions.txt | --build');
  if (args[0] === '--build') build();
  else {
    const score = assess(parse(fs.readFileSync(args[0], 'utf8')));
    console.log(JSON.stringify({ total: cases.length, ...score }, null, 2));
    if (score.wrong) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
