#!/usr/bin/env node
/**
 * Diff Jest failures between a baseline run and a branch run.
 *
 * Reads two Jest logs, collects failing suites and tests, and prints what is NEW in the branch
 * and what is FIXED versus the baseline.
 *
 * Usage:
 *   node tools/test-baseline-diff.js <baseline.log> <branch.log>
 */

'use strict';

const fs = require('fs');

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;

/**
 * Extracts failures from a Jest log.
 * @param {string} logPath - Jest log file.
 * @returns {Array<[string, string|null]>} [kind, name] pairs in log order.
 */
function fails(logPath) {
  const txt = fs.readFileSync(logPath, 'utf-8').replace(ANSI, '');
  const out = [];
  let cur = null;
  for (const line of txt.split(/\r?\n/)) {
    const s = line.trim();
    let m = s.match(/^FAIL\s+(.*?)\s*$/);
    if (m) {
      cur = m[1].trim();
      out.push(['SUITE', cur]);
      continue;
    }
    m = s.match(/^●\s+(.*?)\s*$/);
    if (m && m[1].trim() !== 'Test suite failed to run') {
      out.push(['TEST', m[1].trim()]);
    } else if (m) {
      out.push(['SUITE-FAIL', cur]);
    }
  }
  return out;
}

/**
 * Counts occurrences of each failure, keeping first-seen order.
 * @param {Array<[string, string|null]>} list - Failure list.
 * @returns {Map<string, {key: [string, string|null], count: number}>} Counter.
 */
function counter(list) {
  const map = new Map();
  for (const key of list) {
    const id = JSON.stringify(key);
    const entry = map.get(id) || { key, count: 0 };
    entry.count += 1;
    map.set(id, entry);
  }
  return map;
}

/**
 * Multiset subtraction (a - b): keeps only entries whose count in a exceeds b.
 * @param {ReturnType<typeof counter>} a - Minuend.
 * @param {ReturnType<typeof counter>} b - Subtrahend.
 * @returns {Array<{key: [string, string|null], count: number}>} Positive remainders in a's order.
 */
function subtract(a, b) {
  const out = [];
  for (const [id, entry] of a) {
    const left = entry.count - (b.has(id) ? b.get(id).count : 0);
    if (left > 0) {
      out.push({ key: entry.key, count: left });
    }
  }
  return out;
}

/** Entry point. */
function main() {
  const [basePath, branchPath] = process.argv.slice(2);
  if (!branchPath) {
    console.error('Usage: node tools/test-baseline-diff.js <baseline.log> <branch.log>');
    process.exit(1);
  }
  const a = fails(basePath);
  const b = fails(branchPath);
  console.log(`baseline failures: ${a.length}   branch failures: ${b.length}`);
  const added = subtract(counter(b), counter(a));
  const gone = subtract(counter(a), counter(b));
  const show = ({ key, count }) => console.log(`  ${count}x ${key[1]}`);
  console.log('=== NEW failures in branch ===');
  added.forEach(show);
  console.log('=== FIXED vs baseline ===');
  gone.forEach(show);
  const sum = (list) => list.reduce((n, e) => n + e.count, 0);
  console.log(`NET: ${sum(added)} new, ${sum(gone)} fixed`);
}

main();
