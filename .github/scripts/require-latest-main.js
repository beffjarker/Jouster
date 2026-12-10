'use strict';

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

/** Refuses obsolete automatic releases before live changes; manual recovery remains available. */
function requireLatestMain(env, api = lsRemoteMain) {
  if (env.GITHUB_EVENT_NAME !== 'push') return;
  if (env.GITHUB_REF !== 'refs/heads/main') throw new Error('Automatic deployment requires main');
  const latest = api(`repos/${env.GITHUB_REPOSITORY}/git/ref/heads/main`).object?.sha;
  if (!latest) throw new Error('Cannot determine the latest main commit; refusing deployment');
  if (latest !== env.GITHUB_SHA) {
    throw new Error('Superseded by a newer main commit; no deployment started. The newer run owns this release.');
  }
}

if (require.main === module) requireLatestMain(process.env);

module.exports = { requireLatestMain };
