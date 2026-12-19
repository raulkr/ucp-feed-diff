#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { compare } = require('./diff.js');
const usage = 'Usage: node cli.js [--check] before.tsv after.tsv';
const args = process.argv.slice(2);
const check = args.includes('--check');
const files = args.filter(arg => arg !== '--check');

function read(file, label) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    throw new Error('Could not read ' + label + ' feed. Check file path and permissions.');
  }
}

if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
  console.log(usage + '\nCompare full UTF-8 CSV or TSV exports and write JSON to stdout.\n' +
    'Assumes otherwise eligible items, free listing approval and cart capability.\n' +
    'Exit codes: 0 success, 1 changes with --check, 2 input error.');
} else {
  try {
    if (files.length !== 2 || args.length !== 2 + Number(check) || files.some(f => f.startsWith('-'))) {
      throw new Error(usage);
    }
    const result = compare(read(files[0], 'before'), read(files[1], 'after'));
    console.log(JSON.stringify(result, null, 2));
    if (check && result.changes.length) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ error: error.message }));
    process.exitCode = 2;
  }
}
