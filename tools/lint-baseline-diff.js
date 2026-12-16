#!/usr/bin/env node
/**
 * Diff ESLint errors between a baseline run and a branch run.
 *
 * Counts errors per (file, rule) and prints what is NEW in the branch and what was REMOVED
 * versus the baseline. Only files under jouster-ui are considered.
 *
 * Usage:
 *   node tools/lint-baseline-diff.js <baseline.log> <baselineRoot> <branch.log> <branchRoot>
 *
 * <baselineRoot> / <branchRoot> are the checkout paths in each log; they are replaced with "REPO"
 * so the same file in both runs compares equal.
 */

'use strict';

const fs = require('fs');

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;

/**
 * Extracts [file, rule] pairs for every ESLint error in a log.
 * @param {string} logPath - ESLint log file.
 * @param {string} root - Checkout root to normalise to "REPO".
 * @returns {Array<[string|null, string]>} Error list, in log order.
 */
function errs(logPath, root) {
  const txt = fs.readFileSync(logPath, 'utf-8').replace(ANSI, '');
  const out = [];
  let cur = null;
  for (const line of txt.split(/\r?\n/)) {
    const s = line.trim();
    if (s.includes('jouster-ui') && ['.ts', '.html', '.scss', '.js'].some((ext) => s.endsWith(ext))) {
      cur = s.split(root).join('REPO');
      continue;
    }
    if (/^\d+:\d+\s+error\s/.test(s)) {
      const rule = s.includes('@') ? s.slice(s.lastIndexOf('@') + 1).trim() : '?';
      out.push([cur, rule]);
    }
  }
  return out;
}

/**
 * Counts occurrences of each [file, rule] pair, keeping first-seen order.
 * @param {Array<[string|null, string]>} list - Error list.
 * @returns {Map<string, {key: [string|null, string], count: number}>} Counter.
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
 * @returns {Array<{key: [string|null, string], count: number}>} Positive remainders in a's order.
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
  const [basePath, baseRoot, branchPath, branchRoot] = process.argv.slice(2);
  if (!branchRoot) {
    console.error('Usage: node tools/lint-baseline-diff.js <baseline.log> <baselineRoot> <branch.log> <branchRoot>');
    process.exit(1);
  }
  const base = errs(basePath, baseRoot);
  const branch = errs(branchPath, branchRoot);
  console.log(`baseline errors: ${base.length}   branch errors: ${branch.length}`);
  const cb = counter(base);
  const cn = counter(branch);
  const added = subtract(cn, cb);
  const gone = subtract(cb, cn);
  const show = ({ key, count }) => console.log(`  ${count}x ${(key[0] || '(no file)').split('\\').pop()} -> ${key[1]}`);
  console.log('=== NEW in branch ===');
  added.forEach(show);
  console.log('=== REMOVED vs baseline ===');
  gone.forEach(show);
  console.log(`NET: ${added.length} new, ${gone.length} removed`);
}

main();
