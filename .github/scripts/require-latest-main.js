'use strict';

const { execFileSync } = require('node:child_process');

/** Refuses obsolete automatic releases before live changes; manual recovery remains available. */
function requireLatestMain(env, api = (endpoint) => JSON.parse(execFileSync('gh', ['api', endpoint],
  { encoding: 'utf8' }))) {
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
