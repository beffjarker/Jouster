'use strict';

const { appendFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');

/**
 * Reads the latest main commit with git (no gh CLI needed on self-hosted runners). actions/checkout leaves
 * credentials for origin, so private repositories work too.
 * @returns {{ object: { sha: string | undefined } }} the same shape as the GitHub git/ref API
 */
function lsRemoteMain() {
  const out = execFileSync('git', ['ls-remote', 'origin', 'refs/heads/main'], { encoding: 'utf8' });
  return { object: { sha: out.split(/\s+/)[0] || undefined } };
}

/**
 * Decides whether this automatic release is still the newest main commit; manual recovery is always allowed.
 * @returns {boolean} false when a newer main commit supersedes this run (its live steps should be skipped)
 */
function requireLatestMain(env, api = lsRemoteMain) {
  if (env.GITHUB_EVENT_NAME !== 'push') return true;
  if (env.GITHUB_REF !== 'refs/heads/main') throw new Error('Automatic deployment requires main');
  const latest = api(`repos/${env.GITHUB_REPOSITORY}/git/ref/heads/main`).object?.sha;
  if (!latest) throw new Error('Cannot determine the latest main commit; refusing deployment');
  return latest === env.GITHUB_SHA;
}

/** Writes `latest=true|false` for `if: steps.<id>.outputs.latest == 'true'` gates; superseded runs end green. */
function main(env = process.env, api = lsRemoteMain, log = console.log) {
  const latest = requireLatestMain(env, api);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `latest=${latest}\n`);
  if (!latest) {
    log('::notice::Superseded by a newer main commit; deployment skipped. The newer run owns this release.');
  }
  return latest;
}

if (require.main === module) main();

module.exports = { main, requireLatestMain };
